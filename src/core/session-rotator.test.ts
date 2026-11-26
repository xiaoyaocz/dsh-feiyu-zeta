import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StreamChunk } from '@deepseek-ai/dsh-llm';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { MemoryDistiller } from '../memory/distiller.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { buildDynamicContextText } from '../persona/prompt-builder.ts';
import { CompanionRuntime } from './runtime.ts';
import { SessionManager } from './session-manager.ts';
import { dailySlotId, evaluateRotationDue, SessionRotator } from './session-rotator.ts';
import { CompanionState, defaultSettings, qqConversationKey } from './state.ts';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length) {
    try { cleanups.pop()!(); } catch { /* ignore */ }
  }
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const silentLogger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

function createFakeStorageDomain() {
  const data = new Map<string, Map<string, unknown>>();
  return {
    async open(spec: { tables: Record<string, unknown> }) {
      for (const name of Object.keys(spec.tables)) {
        if (!data.has(name)) data.set(name, new Map());
      }
      return {
        table(name: string) {
          const tbl = data.get(name)!;
          return {
            get: (k: string) => tbl.get(k),
            put: async (k: string, v: unknown) => { tbl.set(k, structuredClone(v)); },
            update: async (k: string, fn: (cur: unknown) => unknown) => {
              const next = structuredClone(fn(tbl.get(k)));
              tbl.set(k, next);
              return next;
            },
            entries: () => tbl.entries(),
            keys: () => tbl.keys(),
            delete: async (k: string) => { tbl.delete(k); },
          };
        },
        close: async () => {},
      };
    },
  };
}

function makeFakeLlm(responder: (system: string) => string) {
  return {
    listProviders: () => ['deepseek-account'],
    listModels: async () => [{ id: 'deepseek-chat', name: 'DeepSeek Chat' }],
    async *stream(opts: { system?: string }): AsyncIterable<StreamChunk> {
      const text = responder(opts.system || '');
      yield { type: 'block-start', index: 0, blockType: 'text' } as StreamChunk;
      yield { type: 'text-delta', index: 0, text } as unknown as StreamChunk;
      yield { type: 'block-end', index: 0, block: { type: 'text', text } } as unknown as StreamChunk;
      yield { type: 'finish', reason: { kind: 'stop' } } as unknown as StreamChunk;
    },
  };
}

async function createRotationHarness(llmResponder?: (system: string) => string) {
  const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-rotator-'));
  tempDirs.push(dataDir);

  const llm = llmResponder ? makeFakeLlm(llmResponder) : undefined;
  const agents = {
    get: () => undefined,
    create: async (opts: { sessionId: string }) => {
      const agent = {
        id: opts.sessionId,
        status: 'idle',
        session: {
          id: opts.sessionId,
          snapshotEvents: () => [],
        },
        followup() {},
        cancel() {},
        async whenIdle() {},
      };
      return { agent, dispose: async () => {} };
    },
    resume: async () => {
      throw new Error('no persisted session');
    },
  };

  const ctx = {
    storageDomain: createFakeStorageDomain(),
    agents,
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-chat' }) },
    sessionController: { selectModel: async () => ({ selected: { provider: 'deepseek-account', model: 'deepseek-chat' } }) },
    llm,
    tools: {
      register() {},
      guard() { return () => {}; },
    },
    get(name: string) {
      if (name === 'agents') return agents;
      if (name === 'llm') return llm;
      if (name === 'agentDefaultModel') return this.agentDefaultModel;
      return undefined;
    },
    on() { return () => {}; },
  } as never;

  const state = await CompanionState.open(ctx);
  const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
  cleanups.push(() => memory.close());
  const runtime = new CompanionRuntime(ctx, state, memory, 'bot-app-1', dataDir);
  const cfg = ConfigSchema({ appId: 'bot-app-1', appSecret: 'sec-1' });
  runtime.configureQQ(cfg);

  const distiller = new MemoryDistiller({
    ctx,
    engine: memory,
    logger: silentLogger,
    getSettings: () => state.settings,
    fallbackRoute: () => ({ provider: 'deepseek-account', model: 'deepseek-chat' }),
  });
  runtime.distiller = distiller;

  const manager = new SessionManager(ctx, agents as never, cfg, silentLogger, dataDir);
  return { ctx, state, memory, runtime, distiller, manager, dataDir };
}

describe('core/session-rotator', () => {
  it('evaluates interval, daily, message/token cap, and idle gating accurately', () => {
    const base = defaultSettings().rotation;
    const tz = 'Asia/Shanghai';

    // Disabled -> false
    expect(
      evaluateRotationDue({
        settings: { ...base, enabled: false },
        timeZone: tz,
        scope: 'group',
        now: 10_000_000,
        hasActivity: true,
        sessionStartedAt: 1000,
        lastRotatedAt: 0,
        messageCount: 200,
        tokenCount: 100_000,
      }).due,
    ).toBe(false);

    // No activity -> false (prevents endless empty rotations)
    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'group',
        now: Date.now(),
        hasActivity: false,
        sessionStartedAt: 1000,
        lastRotatedAt: 0,
        messageCount: 0,
        tokenCount: 0,
      }).due,
    ).toBe(false);

    // c2c disabled by default
    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'c2c',
        now: Date.now(),
        hasActivity: true,
        sessionStartedAt: 1000,
        lastRotatedAt: 0,
        messageCount: 120,
        tokenCount: 0,
      }).due,
    ).toBe(false);

    // Interval mode for group (6 hours)
    const startMs = Date.UTC(2026, 10, 26, 0, 0, 0);
    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'group',
        now: startMs + 5 * 3_600_000,
        hasActivity: true,
        sessionStartedAt: startMs,
        lastRotatedAt: 0,
        messageCount: 10,
        tokenCount: 1000,
      }).due,
    ).toBe(false);

    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'group',
        now: startMs + 6 * 3_600_000 + 1,
        hasActivity: true,
        sessionStartedAt: startMs,
        lastRotatedAt: 0,
        messageCount: 10,
        tokenCount: 1000,
      }),
    ).toEqual({ due: true, reason: 'scheduled_interval' });

    // Message & token safety caps
    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'group',
        now: startMs + 10_000,
        hasActivity: true,
        sessionStartedAt: startMs,
        lastRotatedAt: 0,
        messageCount: 80,
        tokenCount: 1000,
      }),
    ).toEqual({ due: true, reason: 'message_limit' });

    expect(
      evaluateRotationDue({
        settings: base,
        timeZone: tz,
        scope: 'group',
        now: startMs + 10_000,
        hasActivity: true,
        sessionStartedAt: startMs,
        lastRotatedAt: 0,
        messageCount: 12,
        tokenCount: 60_000,
      }),
    ).toEqual({ due: true, reason: 'token_limit' });

    // Daily mode at 04:00 Asia/Shanghai
    const before4am = Date.parse('2026-11-26T03:30:00+08:00');
    const after4am = Date.parse('2026-11-26T04:15:00+08:00');
    const yesterday = Date.parse('2026-11-25T20:00:00+08:00');

    expect(dailySlotId(before4am, 4, tz)).toBe('2026-11-25');
    expect(dailySlotId(after4am, 4, tz)).toBe('2026-11-26');

    expect(
      evaluateRotationDue({
        settings: { ...base, mode: 'daily', dailyHour: 4 },
        timeZone: tz,
        scope: 'group',
        now: before4am,
        hasActivity: true,
        sessionStartedAt: yesterday,
        lastRotatedAt: 0,
        messageCount: 10,
        tokenCount: 1000,
      }).due,
    ).toBe(false);

    expect(
      evaluateRotationDue({
        settings: { ...base, mode: 'daily', dailyHour: 4 },
        timeZone: tz,
        scope: 'group',
        now: after4am,
        hasActivity: true,
        sessionStartedAt: yesterday,
        lastRotatedAt: 0,
        messageCount: 10,
        tokenCount: 1000,
      }),
    ).toEqual({ due: true, reason: 'scheduled_daily' });

    // Already rotated after 04:00 today -> does not re-trigger
    expect(
      evaluateRotationDue({
        settings: { ...base, mode: 'daily', dailyHour: 4 },
        timeZone: tz,
        scope: 'group',
        now: after4am + 600_000,
        hasActivity: true,
        sessionStartedAt: yesterday,
        lastRotatedAt: after4am + 60_000,
        messageCount: 10,
        tokenCount: 1000,
      }).due,
    ).toBe(false);
  });

  it('distills memories, persists handover, rotates sessionId, and injects context cleanly into new session', async () => {
    const harness = await createRotationHarness((system) => {
      if (system.includes('后台记忆整理器')) {
        return JSON.stringify({
          episodeSummary: '大家在群里约定周六一起打副本并聊到小鲸鱼喜欢冰美式。',
          topics: ['周六副本', '冰美式'],
          memories: [
            {
              action: 'add',
              kind: 'promise',
              content: '周六晚上八点和群友一起开黑打副本',
              audience: 'group:group-1',
              importance: 5,
              tags: ['副本', '约定'],
            },
          ],
        });
      }
      return JSON.stringify({
        summary: '刚才群里在约周六晚上八点的副本车队，气氛很热闹，阿明负责凑齐奶妈位。',
        ongoingTopics: ['周六副本开黑', '群内凑车队'],
        openLoops: ['阿明还在确认周六奶妈人选', '答应提醒大家上线'],
        carryMemories: [
          {
            kind: 'fact',
            content: '阿明在这波车队里帮忙找治疗位',
            importance: 3,
            tags: ['阿明', '车队'],
          },
        ],
      });
    });

    const convKey = qqConversationKey('bot-app-1', 'group', 'group-1');
    const person = harness.memory.observePerson({
      appId: 'bot-app-1',
      scope: 'group',
      openId: 'user-ming',
      rawName: '阿明',
    });

    const recBefore = await harness.manager.getOrCreate('group', 'group-1', 'user-ming', {
      scope: 'group',
      targetId: 'group-1',
    });
    const prevSessionId = recBefore.sessionId;

    harness.memory.recordTurn({
      conversationKey: convKey,
      conversationLabel: '群聊 · 游戏开黑群',
      scope: 'group',
      peerId: 'group-1',
      speakerPersonIds: [person.id],
      speakerName: '阿明',
      userText: '周六晚上八点打本别忘了哈，我再去问问奶妈',
      assistantText: '记着呢！你找好奶妈在群里吼一声就行',
      sourceSessionId: prevSessionId,
      occurredAt: Date.now() - 10_000,
    });

    const rotator = new SessionRotator({
      runtime: harness.runtime,
      manager: harness.manager,
      distiller: harness.distiller,
      logger: silentLogger,
    });

    const res = await rotator.rotateConversation('group', 'group-1', 'scheduled_interval', { force: true });
    expect(res.rotated).toBe(true);
    expect(res.previousSessionId).toBe(prevSessionId);
    expect(res.newSessionId).toBeTruthy();
    expect(res.newSessionId).not.toBe(prevSessionId);
    expect(res.memoriesAdded).toBeGreaterThanOrEqual(2);
    expect(res.handover?.summary).toContain('周六晚上八点');
    expect(res.handover?.ongoingTopics).toContain('周六副本开黑');
    expect(res.handover?.openLoops).toContain('阿明还在确认周六奶妈人选');
    expect(res.handover?.recentExcerpt).toContain('阿明：周六晚上八点打本别忘了哈');

    // Verify new session receives handover + distilled long-term knowledge
    const freshPromptContext = buildDynamicContextText({
      settings: harness.state.settings,
      binding: {
        key: convKey,
        appId: 'bot-app-1',
        scope: 'group',
        peerId: 'group-1',
        sessionId: res.newSessionId!,
        title: '群聊 · 游戏开黑群',
      },
      isLife: false,
      isSubagent: false,
      artifactsDir: harness.runtime.taskFiles.artifactsDir,
      memoryEngine: harness.memory,
      turnMeta: {
        conversationLabel: '群聊 · 游戏开黑群',
        speakerPersonIds: [person.id],
        queryText: '周六打本怎么样了',
        isAdmin: false,
        recentAttachmentPaths: [],
        sessionMessageCount: 0,
      },
    });

    expect(freshPromptContext).toContain('前情提要：刚才群里在约周六晚上八点的副本车队');
    expect(freshPromptContext).toContain('翻篇前最后几句摘录');
    expect(freshPromptContext).toContain('周六晚上八点和群友一起开黑打副本');

    // Once new session accumulates messages, recentExcerpt stops inflating prompt while summary stays
    const warmedPromptContext = buildDynamicContextText({
      settings: harness.state.settings,
      binding: {
        key: convKey,
        appId: 'bot-app-1',
        scope: 'group',
        peerId: 'group-1',
        sessionId: res.newSessionId!,
      },
      isLife: false,
      isSubagent: false,
      artifactsDir: harness.runtime.taskFiles.artifactsDir,
      memoryEngine: harness.memory,
      turnMeta: {
        conversationLabel: '群聊 · 游戏开黑群',
        speakerPersonIds: [person.id],
        queryText: '聊点别的',
        isAdmin: false,
        recentAttachmentPaths: [],
        sessionMessageCount: 20,
      },
    });

    expect(warmedPromptContext).toContain('前情提要：');
    expect(warmedPromptContext).not.toContain('翻篇前最后几句摘录');

    await rotator.dispose();
    await harness.manager.disposeAll();
    harness.memory.close();
  });

  it('gracefully falls back to extractive handover when LLM is unavailable', async () => {
    const harness = await createRotationHarness(undefined);
    const convKey = qqConversationKey('bot-app-1', 'group', 'group-fallback');

    harness.memory.recordTurn({
      conversationKey: convKey,
      conversationLabel: '群聊 · 技术摸鱼群',
      scope: 'group',
      peerId: 'group-fallback',
      speakerPersonIds: [],
      speakerName: '小张',
      userText: '明天上午记得把测试报告发群里',
      assistantText: '没问题，整理完就发',
      occurredAt: Date.now() - 5000,
    });

    const rotator = new SessionRotator({
      runtime: harness.runtime,
      manager: harness.manager,
      distiller: harness.distiller,
      logger: silentLogger,
    });

    const res = await rotator.rotateConversation('group', 'group-fallback', 'manual_ui', { force: true });
    expect(res.rotated).toBe(true);
    expect(res.handover?.summary).toContain('明天上午记得把测试报告发群里');
    expect(res.handover?.recentExcerpt).toContain('小张：明天上午记得把测试报告发群里');

    await rotator.dispose();
    await harness.manager.disposeAll();
    harness.memory.close();
  });
});

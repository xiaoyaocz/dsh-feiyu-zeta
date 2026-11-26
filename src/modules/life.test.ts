import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { LifeCoordinator } from './life.ts';

const tempDirs: string[] = [];

afterEach(() => {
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

async function createTestHarness(opts: {
  agentsRegistry: Record<string, unknown>;
  selectModel?: (req: unknown) => Promise<unknown>;
}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-life-'));
  tempDirs.push(dataDir);

  const ctx = {
    storageDomain: createFakeStorageDomain(),
    agents: opts.agentsRegistry,
    sessionController: opts.selectModel ? { selectModel: opts.selectModel } : undefined,
    tools: {
      register() {},
      guard() { return () => {}; },
    },
    get(name: string) {
      if (name === 'agents') return opts.agentsRegistry;
      return undefined;
    },
    on() { return () => {}; },
  } as never;

  const state = await CompanionState.open(ctx);
  await state.patchSettings({ life: { enabled: true } });
  const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
  const runtime = new CompanionRuntime(ctx, state, memory, 'app-1', dataDir);
  runtime.configureQQ(ConfigSchema({}));
  return { ctx, state, memory, runtime, dataDir };
}

describe('modules/life', () => {
  it('reuses a live agent, aligns model, reads snapshotEvents, and updates summary', async () => {
    const selectedModels: unknown[] = [];
    const liveEvents = [
      { type: 'session', data: {} },
    ] as Array<Record<string, unknown>>;

    const liveAgent = {
      id: 'life-existing-1',
      status: 'idle',
      session: {
        id: 'life-existing-1',
        snapshotEvents: () => liveEvents,
      },
      followup() {
        liveEvents.push(
          { type: 'turn/start', data: { turn: 1 } },
          { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '去海边看了一圈云朵' }] } } },
          { type: 'turn/end', data: { turn: 1, reason: { kind: 'stop' } } },
        );
      },
      cancel() {},
      async whenIdle() {},
    };

    const harness = await createTestHarness({
      agentsRegistry: {
        get: (id: string) => (id === 'life-existing-1' ? liveAgent : undefined),
        create: async () => { throw new Error('should not create when live exists'); },
        resume: async () => { throw new Error('should not resume when live exists'); },
      },
      selectModel: async (req) => { selectedModels.push(req); },
    });

    await harness.state.updateLife((cur) => ({ ...cur, sessionId: 'life-existing-1' }));
    const life = new LifeCoordinator({
      ctx: harness.ctx,
      runtime: harness.runtime,
      logger: silentLogger,
      composeSetup: async () => ({}),
      resolveModel: async () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
    });

    const res = await life.wakeNow('测试唤醒');
    expect(res.started).toBe(true);
    expect(selectedModels).toEqual([
      { sessionId: 'life-existing-1', provider: 'deepseek-account', model: 'deepseek-flash' },
    ]);
    expect(harness.state.life.status).toBe('idle');
    expect(harness.state.life.summary).toContain('看了一圈云朵');

    await life.dispose();
    harness.memory.close();
  });

  it('creates a fresh sessionId and ensures artifactsDir when resume throws, and captures turn/end errors', async () => {
    const createdIds: string[] = [];
    let shouldFailTurn = true;

    const harness = await createTestHarness({
      agentsRegistry: {
        get: () => undefined,
        resume: async () => { throw new Error('already owned by an active write handle'); },
        create: async (opts: { sessionId: string }) => {
          createdIds.push(opts.sessionId);
          const evs: Array<Record<string, unknown>> = [];
          const agent = {
            id: opts.sessionId,
            status: 'idle',
            session: { id: opts.sessionId, snapshotEvents: () => evs },
            followup() {
              if (shouldFailTurn) {
                evs.push({
                  type: 'turn/end',
                  data: { turn: 1, reason: { kind: 'error', error: { message: 'mock model boom' } } },
                });
              } else {
                evs.push(
                  { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '正常完成一轮' }] } } },
                  { type: 'turn/end', data: { turn: 2, reason: { kind: 'stop' } } },
                );
              }
            },
            cancel() {},
            async whenIdle() {},
          };
          return { agent, dispose: async () => {} };
        },
      },
    });

    await harness.state.updateLife((cur) => ({ ...cur, sessionId: 'life-stale-id' }));
    const life = new LifeCoordinator({
      ctx: harness.ctx,
      runtime: harness.runtime,
      logger: silentLogger,
      composeSetup: async () => ({}),
      resolveModel: async () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
    });

    const first = await life.wakeNow('异常测试');
    expect(first.started).toBe(false);
    expect(first.reason).toBe('mock model boom');
    expect(createdIds[0]).not.toBe('life-stale-id');
    expect(existsSync(harness.runtime.taskFiles.artifactsDir)).toBe(true);
    expect(harness.state.life.error).toBe('mock model boom');

    shouldFailTurn = false;
    const second = await life.wakeNow('恢复测试');
    expect(second.started).toBe(true);
    expect(harness.state.life.error).toBeUndefined();
    expect(harness.state.life.summary).toBe('正常完成一轮');

    await life.dispose();
    harness.memory.close();
  });

  it('treats turn/end kind=completed as normal completion', async () => {
    const harness = await createTestHarness({
      agentsRegistry: {
        get: () => undefined,
        resume: async () => { throw new Error('missing'); },
        create: async (opts: { sessionId: string }) => {
          const evs: Array<Record<string, unknown>> = [];
          const agent = {
            id: opts.sessionId,
            status: 'idle',
            session: { id: opts.sessionId, snapshotEvents: () => evs },
            followup() {
              evs.push(
                { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '自己去看了会儿云' }] } } },
                { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
              );
            },
            cancel() {},
            async whenIdle() {},
          };
          return { agent, dispose: async () => {} };
        },
      },
    });

    const life = new LifeCoordinator({
      ctx: harness.ctx,
      runtime: harness.runtime,
      logger: silentLogger,
      composeSetup: async () => ({}),
      resolveModel: async () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
    });

    const res = await life.wakeNow('completed reason test');
    expect(res.started).toBe(true);
    expect(harness.state.life.status).toBe('idle');
    expect(harness.state.life.error).toBeUndefined();

    await life.dispose();
    harness.memory.close();
  });

  it('auto-discovers all chatted C2C, group, and group @member targets and sends <@memberOpenId> cleanly', async () => {
    const sentMessages: Array<{ scope: string; targetId: string; text: string }> = [];
    const liveAgent = {
      id: 'life-auto-contact',
      status: 'idle',
      session: { id: 'life-auto-contact', snapshotEvents: () => [] },
      followup() {},
      cancel() {},
      async whenIdle() {},
    };

    const harness = await createTestHarness({
      agentsRegistry: {
        get: (id: string) => (id === 'life-auto-contact' ? liveAgent : undefined),
        create: async () => { throw new Error('unexpected create'); },
        resume: async () => { throw new Error('unexpected resume'); },
      },
    });

    try {
      await harness.state.patchSettings({
        life: {
          enabled: true,
          allowContact: true,
          contactAllKnown: true,
          quietStart: 0,
          quietEnd: 0,
          dailyContactLimit: 10,
          contactCooldownMinutes: 5,
        },
      });
      await harness.state.updateLife((cur) => ({ ...cur, sessionId: 'life-auto-contact' }));

      harness.runtime.attachGateway(
        {
          manager: { findByAgent: () => undefined, currentSessionIdFor: () => undefined } as never,
          sender: {
            sendMarkdown: async (target, content) => {
              sentMessages.push({ scope: target.scope, targetId: target.targetId, text: content });
              return { id: `msg-${sentMessages.length}` };
            },
          },
          mediaSender: {} as never,
          sendMediaFile: async () => ({ outcome: 'sent' }),
          mediaRoot: harness.dataDir,
        },
        'app-1',
      );

      // Simulate C2C friend, group chat, and a specific speaker in that group
      const friend = harness.memory.observePerson({ appId: 'app-1', scope: 'c2c', openId: 'c2c-alice', rawName: '小爱' });
      const grpSpeaker = harness.memory.observePerson({ appId: 'app-1', scope: 'group', openId: 'member-bob', rawName: '阿波' });
      harness.memory.observeGroupMember({
        appId: 'app-1',
        groupOpenId: 'group-game',
        memberOpenId: 'member-bob',
        personId: grpSpeaker.id,
        displayName: '阿波',
      });
      await harness.state.observeConversation({ appId: 'app-1', scope: 'c2c', peerId: friend.identities![0]!.openId, active: true });
      await harness.state.observeConversation({ appId: 'app-1', scope: 'group', peerId: 'group-game', title: '群聊 · 游戏群', active: true });

      const candidates = harness.runtime.listContactCandidates();
      expect(candidates.some((c) => c.target === 'c2c:c2c-alice' && c.lifeAllowed)).toBe(true);
      expect(candidates.some((c) => c.target === 'group:group-game' && c.lifeAllowed)).toBe(true);
      expect(candidates.some((c) => c.target === 'group:group-game@member-bob' && c.lifeAllowed)).toBe(true);

      // Send via group:groupOpenId@memberOpenId
      const r1 = await harness.runtime.sendText(
        liveAgent,
        '晚上上线吗？',
        'group:group-game@member-bob',
        new AbortController().signal,
      );
      expect(r1.target).toBe('group:group-game@member-bob');
      expect(sentMessages[0]).toEqual({
        scope: 'group',
        targetId: 'group-game',
        text: '<@member-bob> 晚上上线吗？',
      });

      // Send via mentionOpenId param when <@id> is already present (should not duplicate tag)
      harness.memory.observeGroupMember({
        appId: 'app-1',
        groupOpenId: 'group-game',
        memberOpenId: 'member-carol',
        displayName: '卡罗尔',
      });
      await harness.runtime.sendText(
        liveAgent,
        '嗨 <@member-carol> 早呀',
        'group:group-game',
        new AbortController().signal,
        { mentionOpenId: 'member-carol' },
      );
      expect(sentMessages[1]).toEqual({
        scope: 'group',
        targetId: 'group-game',
        text: '嗨 <@member-carol> 早呀',
      });

      // Blocking parent group also blocks group_mention under it
      await harness.state.patchSettings({ life: { blockedTargets: ['group:group-game'] } });
      await expect(
        harness.runtime.sendText(
          liveAgent,
          '再问一句',
          'group:group-game@member-bob',
          new AbortController().signal,
        ),
      ).rejects.toThrow('排除');
    } finally {
      harness.memory.close();
    }
  });
});

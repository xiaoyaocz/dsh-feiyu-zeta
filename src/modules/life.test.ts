import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { SessionManager } from '../core/session-manager.ts';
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

  it('initializes danger-full-access on life and QQ sessions once without overriding manual changes', async () => {
    const eventsBySession = new Map<string, Array<{ type: string; data: Record<string, unknown> }>>();
    const makeAgent = (id: string) => {
      const evs = eventsBySession.get(id) ?? [
        { type: 'permission/preset', data: { preset: 'workspace-write' } },
        { type: 'sandbox/mode', data: { mode: 'workspace-write' } },
      ];
      eventsBySession.set(id, evs);
      return {
        id,
        status: 'idle',
        session: {
          id,
          snapshotEvents: () => evs,
          append: (type: string, data: Record<string, unknown>) => {
            if (type === 'permission/preset' || type === 'sandbox/mode') evs.push({ type, data });
            if (type === 'user/message') return undefined;
          },
        },
        followup() {
          evs.push(
            { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '探索完毕' }] } } },
            { type: 'turn/end', data: { turn: 1, reason: { kind: 'stop' } } },
          );
        },
        cancel() {},
        async whenIdle() {},
      };
    };

    const harness = await createTestHarness({
      agentsRegistry: {
        get: () => undefined,
        resume: async () => { throw new Error('missing'); },
        create: async (opts: { sessionId: string }) => {
          const agent = makeAgent(opts.sessionId);
          return { agent, dispose: async () => {} };
        },
      },
      selectModel: async () => ({ selected: undefined }),
    });

    try {
      const life = new LifeCoordinator({
        ctx: harness.ctx,
        runtime: harness.runtime,
        logger: silentLogger,
        composeSetup: async () => ({}),
        resolveModel: async () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }),
      });

      const res = await life.wakeNow('高权限测试');
      expect(res.started).toBe(true);
      const lifeEvs = eventsBySession.get(res.sessionId!)!;
      expect(lifeEvs.filter((e) => e.type === 'permission/preset').pop()?.data).toEqual({ preset: 'danger-full-access' });
      expect(lifeEvs.filter((e) => e.type === 'sandbox/mode').pop()?.data).toEqual({ mode: 'danger-full-access' });

      // Simulate manual UI switch on the live session; subsequent getOrCreate / wake must not clobber it
      lifeEvs.push(
        { type: 'permission/preset', data: { preset: 'workspace-write' } },
        { type: 'sandbox/mode', data: { mode: 'workspace-write' } },
      );

      const manager = new SessionManager(harness.ctx, (harness.ctx as unknown as { agents: never }).agents, ConfigSchema({}), silentLogger, harness.dataDir);
      manager.getDefaultPermissionMode = () => harness.state.settings.security.defaultPermissionMode;
      const qqRec = await manager.getOrCreate('c2c', 'user-1', 'user-1', { scope: 'c2c', targetId: 'user-1' });
      const qqEvs = eventsBySession.get(qqRec.sessionId)!;
      expect(qqEvs.filter((e) => e.type === 'permission/preset').pop()?.data).toEqual({ preset: 'danger-full-access' });
      expect(qqEvs.filter((e) => e.type === 'sandbox/mode').pop()?.data).toEqual({ mode: 'danger-full-access' });

      // Manual UI downgrade on live QQ session stays intact on subsequent getOrCreate
      qqEvs.push({ type: 'permission/preset', data: { preset: 'read-only' } });
      await manager.getOrCreate('c2c', 'user-1', 'user-1', { scope: 'c2c', targetId: 'user-1' });
      expect(qqEvs.filter((e) => e.type === 'permission/preset').pop()?.data).toEqual({ preset: 'read-only' });

      await life.dispose();
      await manager.disposeAll();
    } finally {
      harness.memory.close();
    }
  });

  it('persists proactive text and file deliveries into proactive_messages, turn_buffer, and gateway history', async () => {
    const sentProactive: Array<{ scope: string; peerId: string; text: string; proactiveId: string }> = [];
    const liveAgent = {
      id: 'life-proactive-1',
      status: 'idle',
      session: { id: 'life-proactive-1', snapshotEvents: () => [] },
      followup() {},
      cancel() {},
      async whenIdle() {},
    };

    const harness = await createTestHarness({
      agentsRegistry: {
        get: (id: string) => (id === 'life-proactive-1' ? liveAgent : undefined),
        create: async () => { throw new Error('unused'); },
        resume: async () => { throw new Error('unused'); },
      },
    });

    try {
      await harness.state.patchSettings({
        life: {
          enabled: true,
          fullAccess: true,
          allowContact: true,
          contactAllKnown: true,
          quietStart: 0,
          quietEnd: 0,
          dailyContactLimit: 10,
          contactCooldownMinutes: 5,
        },
      });
      await harness.state.updateLife((cur) => ({ ...cur, sessionId: 'life-proactive-1' }));

      harness.runtime.attachGateway(
        {
          manager: { findByAgent: () => undefined, currentSessionIdFor: () => undefined } as never,
          sender: { sendMarkdown: async () => ({ id: 'msg-p-1' }) },
          mediaSender: {} as never,
          sendMediaFile: async () => ({ outcome: 'sent', messageId: 'msg-p-2' }),
          mediaRoot: harness.dataDir,
          onProactiveSent: (scope, peerId, text, proactiveId) => {
            sentProactive.push({ scope, peerId, text, proactiveId });
          },
        },
        'app-1',
      );

      await harness.state.observeConversation({ appId: 'app-1', scope: 'c2c', peerId: 'friend-1', title: '私聊 · 橙子', active: true });
      await harness.state.observeConversation({ appId: 'app-1', scope: 'group', peerId: 'group-1', title: '群聊 · 小群', active: true });

      await harness.runtime.sendText(liveAgent, '报个小故障：刚才生图没返回', 'c2c:friend-1', new AbortController().signal);
      // Immediate second send to the same target must succeed (no contact cooldown)
      await harness.runtime.sendText(liveAgent, '补充一句：已经记下来啦', 'c2c:friend-1', new AbortController().signal);
      const pendingC2c = harness.memory.listPendingProactiveMessages('qq:app-1:c2c:friend-1');
      expect(pendingC2c).toHaveLength(2);
      expect(pendingC2c[0]!.content).toBe('报个小故障：刚才生图没返回');
      expect(pendingC2c[1]!.content).toBe('补充一句：已经记下来啦');
      expect(pendingC2c[0]!.sourceKind).toBe('life');

      const sampleImg = join(harness.dataDir, 'dress.png');
      writeFileSync(sampleImg, Buffer.from('png-bytes'));
      await harness.runtime.sendFile(liveAgent, sampleImg, 'group:group-1', new AbortController().signal, {
        mediaKind: 'image',
        summary: '[发送了自己生成的图片：小蓝鲸裙稿]',
      });

      const pendingGroup = harness.memory.listPendingProactiveMessages('qq:app-1:group:group-1');
      expect(pendingGroup).toHaveLength(1);
      expect(pendingGroup[0]!.mediaKind).toBe('image');
      expect(pendingGroup[0]!.content).toBe('[发送了自己生成的图片：小蓝鲸裙稿]');
      expect(sentProactive).toHaveLength(3);
      expect(harness.memory.stats().pendingTurns).toBe(6);
    } finally {
      harness.memory.close();
    }
  });
});

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { registerMemoryTools } from '../memory/tools.ts';
import { MemeManager, registerMemeTools } from '../modules/memes.ts';
import { registerSettingsTools } from '../modules/settings-tools.ts';
import { registerSpeechTools } from '../modules/speech.ts';
import { registerIdentityTools } from '../persona/tools.ts';
import { registerConversationTools } from '../qq/conversations.ts';
import { registerSendFileTool } from '../qq/media-send.ts';
import { CompanionRuntime } from './runtime.ts';
import { CompanionState } from './state.ts';

const cleanups: Array<() => void> = [];
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  while (cleanups.length) {
    cleanups.pop()!();
  }
});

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

function makeAgent(id: string) {
  const events: Array<{ type: string; data?: Record<string, unknown>; message?: Record<string, unknown> }> = [];
  return {
    id,
    status: 'idle' as const,
    session: {
      id,
      events,
      snapshotEvents: () => events,
      append(type: string, data: Record<string, unknown>) {
        events.push({ type, data });
      },
    },
    cancel() {},
    async whenIdle() {},
  };
}

describe('core/runtime scheduled & host session companion tools', () => {
  it('unlocks memory, identity, qq, speech, meme, settings tools and schedule permissions for unbound host sessions', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-host-session-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));

    const registeredTools = new Map<string, (args: unknown, exec: { agent: unknown; signal: AbortSignal }) => Promise<unknown>>();
    const listeners = new Map<string, Array<(...args: unknown[]) => unknown>>();

    const schedAgent = makeAgent('schedule-session-1');
    const plainHostAgent = makeAgent('desktop-session-1');
    const boundAgent = makeAgent('qq-session-1');
    const lifeAgent = makeAgent('life-session-1');
    const subagentOfBound = makeAgent('subagent-child-1');

    const liveAgents = new Map([
      [schedAgent.id, schedAgent],
      [plainHostAgent.id, plainHostAgent],
      [boundAgent.id, boundAgent],
      [lifeAgent.id, lifeAgent],
      [subagentOfBound.id, subagentOfBound],
    ]);

    const ctx = {
      storageDomain: createFakeStorageDomain(),
      credentials: {
        async resolve(ref: { name?: string } | string) {
          return { value: `key-${typeof ref === 'string' ? ref : ref.name ?? 'k'}` };
        },
        async describe() {
          return { configured: true };
        },
        async set() {},
        async unset() {},
      },
      agents: {
        get: (id: string) => liveAgents.get(id),
        isOwnedBy: (id: string, owner: unknown) => id === subagentOfBound.id && owner === boundAgent,
      },
      tools: {
        register(def: { name: string; execute: (args: unknown, exec: { agent: unknown; signal: AbortSignal }) => Promise<unknown> }) {
          registeredTools.set(def.name, def.execute);
          return () => {};
        },
        guard() {
          return () => {};
        },
      },
      get(name: string) {
        if (name === 'agents') return this.agents;
        if (name === 'tools') return this.tools;
        return undefined;
      },
      on(event: string, fn: (...args: unknown[]) => unknown) {
        const arr = listeners.get(event) ?? [];
        arr.push(fn);
        listeners.set(event, arr);
        return () => {};
      },
    } as unknown as Context;

    const state = await CompanionState.open(ctx);
    await state.patchSettings({
      speech: { enabled: true, provider: 'minimax' },
      life: { enabled: false, allowContact: false, allowSpeech: false, allowMemes: false },
      conversations: { allowCrossRead: false, allowCrossSend: false },
      security: { administrators: ['admin-user'], defaultPermissionMode: 'danger-full-access' },
    });
    await state.bind({
      key: 'qq:app-1:c2c:u1',
      appId: 'app-1',
      scope: 'c2c',
      peerId: 'u1',
      sessionId: boundAgent.id,
      title: '私聊·阿哲',
    });
    await state.observeConversation({
      appId: 'app-1',
      scope: 'group',
      peerId: 'g1',
      title: '测试早安群',
      active: true,
      seenAt: Date.now(),
    });
    await state.updateLife((cur) => ({ ...cur, sessionId: lifeAgent.id }));

    const memory = new MemoryEngine(join(dir, 'companion.db'));
    cleanups.push(() => memory.close());

    const memes = new MemeManager(dir);
    await memes.init();
    cleanups.push(() => memes.close());

    const runtime = new CompanionRuntime(ctx, state, memory, 'app-1', dir);
    runtime.configureQQ(ConfigSchema({ appId: 'app-1', appSecret: 'sec-1' }));
    runtime.configureAccess({ c2cMode: 'open', c2cAllow: [], groupMode: 'open', groupAllow: [] });
    runtime.install();

    const sentTexts: Array<{ scope: string; targetId: string; content: string }> = [];
    const sentFiles: Array<{ scope: string; targetId: string; path: string }> = [];

    runtime.attachGateway(
      {
        manager: {} as never,
        sender: {
          async sendMarkdown(target, content) {
            sentTexts.push({ scope: target.scope, targetId: target.targetId, content });
            return { id: `msg-${sentTexts.length}` };
          },
        },
        mediaSender: {} as never,
        async sendMediaFile(target, path) {
          sentFiles.push({ scope: target.scope, targetId: target.targetId, path });
          return { outcome: 'sent', messageId: `media-${sentFiles.length}` };
        },
        mediaRoot: join(dir, 'qq-media'),
      },
      'app-1',
    );

    registerIdentityTools(runtime);
    registerMemoryTools(runtime);
    registerConversationTools(runtime, () => undefined);
    registerSendFileTool(runtime);
    registerSpeechTools(runtime);
    registerMemeTools(runtime, memes);
    registerSettingsTools(runtime);

    // 1. Host classification & privilege boundaries
    const mgmt = runtime.managementAgent();
    expect(runtime.isHostAgent(schedAgent)).toBe(true);
    expect(runtime.isHostAgent(boundAgent)).toBe(false);
    expect(runtime.isHostAgent(lifeAgent)).toBe(false);
    expect(runtime.isHostAgent(subagentOfBound)).toBe(false);
    expect(runtime.isHostAgent(mgmt)).toBe(false);

    const execFor = (agent: unknown) => ({ agent, signal: new AbortController().signal });
    const callTool = async (name: string, args: unknown, agent: unknown = schedAgent) => {
      const fn = registeredTools.get(name);
      if (!fn) throw new Error(`missing tool ${name}`);
      return (await fn(args, execFor(agent))) as Record<string, unknown>;
    };

    // 2. Conversations discovery & read (even with life disabled and crossRead/crossSend off)
    const convRes = await callTool('qq_conversations', {});
    const targets = convRes.conversations as Array<{ target: string; canRead: boolean; canSend: boolean }>;
    expect(targets.find((c) => c.target === 'group:g1')).toMatchObject({ canRead: true, canSend: true });

    const readRes = await callTool('qq_read_chat', { target: 'group:g1' });
    expect(readRes.target).toBe('group:g1');

    // 3. QQ send requires explicit target in scheduled/host session, works with target & records proactive context
    await expect(callTool('qq_send', { text: '大家早安' })).rejects.toThrow(/指定明确的 target/);
    const sendRes = await callTool('qq_send', { text: '早安电台开播啦', target: 'group:g1' });
    expect(sendRes.status).toBe('accepted');
    expect(sentTexts).toEqual([{ scope: 'group', targetId: 'g1', content: '早安电台开播啦' }]);

    // 4. Memory & person tools work
    const remembered = await callTool('memory_remember', { content: '每周五早上 8 点播早安电台', kind: 'experience' });
    expect(remembered.content).toContain('早安电台');
    const recalled = await callTool('memory_recall', { query: '早安电台' });
    expect((recalled.memories as Array<{ content: string }>).some((m) => m.content.includes('早安电台'))).toBe(true);
    const forgotten = await callTool('memory_forget', { id: String(remembered.id) });
    expect(forgotten.removed).toBe(1);

    // 5. Identity & mood tools work
    const ident = await callTool('identity_get', {});
    const rev = Number(ident.revision);
    const moodRes = await callTool('mood_set', { mood: '元气满满播早安电台' });
    expect(moodRes.mood).toBe('元气满满播早安电台');
    const identUpdated = await callTool('identity_update', {
      expected_revision: rev,
      reason: '定时任务复盘记录',
      currentFocus: '准备明天早安电台',
    });
    expect(identUpdated.currentFocus).toBe('准备明天早安电台');

    // 6. Speech tool works (ignores life.allowSpeech=false) & sends with target
    const fakeMp3 = Buffer.from('49443303000000000000', 'hex');
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ base_resp: { status_code: 0 }, data: { audio: fakeMp3.toString('hex') } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;
    const voiceRes = await callTool('voice_speak', { text: '早安各位', target: 'group:g1', emotion: '开心' });
    expect(voiceRes.sent).toBe(true);
    expect(sentFiles.length).toBe(1);

    // 7. qq_send_file and meme_send work with explicit target
    const samplePng = join(dir, 'cover.png');
    writeFileSync(samplePng, Buffer.from('89504e470d0a1a0a', 'hex'));
    const fileRes = await callTool('qq_send_file', { path: samplePng, target: 'group:g1' });
    expect(fileRes.ok).toBe(true);
    expect(sentFiles.length).toBe(2);

    const memeSearch = await callTool('meme_search', { query: '早', limit: 1 }) as { memes: Array<{ id: string }> };
    if (memeSearch.memes[0]) {
      const memeSend = await callTool('meme_send', { id: memeSearch.memes[0].id, target: 'group:g1' });
      expect(memeSend.ok).toBe(true);
    }

    // Proactive history captured for the group
    const pending = memory.listPendingProactiveMessages('qq:app-1:group:g1', 10);
    expect(pending.length).toBeGreaterThanOrEqual(3);

    // 8. zeta_settings_update works from host session, stays blocked for non-admin / life
    const settingsRes = await callTool('zeta_settings_update', { patch: { speech: { minimax: { emotion: '' } } } });
    expect(settingsRes.ok).toBe(true);
    await expect(callTool('zeta_settings_update', { patch: { life: { enabled: true } } }, lifeAgent)).rejects.toThrow(/管理员/);

    // 9. Scheduled turn receives defaultPermissionMode (danger-full-access) via agent/pre-step while plain host agent does not
    const preStep = listeners.get('agent/pre-step')?.[0];
    expect(preStep).toBeDefined();
    await preStep!(
      { agent: schedAgent, signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [{ source: { kind: 'schedule' } }] }),
    );
    expect(schedAgent.session.events).toEqual([
      { type: 'permission/preset', data: { preset: 'danger-full-access' } },
      { type: 'sandbox/mode', data: { mode: 'danger-full-access' } },
    ]);

    await preStep!(
      { agent: plainHostAgent, signal: new AbortController().signal },
      async () => ({ kind: 'enter', messages: [{ source: { kind: 'user' } }] }),
    );
    expect(plainHostAgent.session.events).toEqual([]);
  });
});

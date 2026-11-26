import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { SessionManager } from '../core/session-manager.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryDistiller } from '../memory/distiller.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { LifeCoordinator } from '../modules/life.ts';
import { COMPANION_API_PATH } from '../shared/http-paths.ts';
import { registerCompanionApiRoutes } from './routes.ts';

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

async function createClearHarness() {
  const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-clear-'));
  tempDirs.push(dataDir);

  const agents = {
    get: () => undefined,
    create: async () => { throw new Error('unused'); },
    resume: async () => { throw new Error('unused'); },
  };

  const ctx = {
    storageDomain: createFakeStorageDomain(),
    agents,
    connection: {
      admit: () => ({ peer: { principal: { kind: 'owner' } } }),
    },
    tools: {
      register() {},
      guard() { return () => {}; },
    },
    get(name: string) {
      if (name === 'agents') return agents;
      return undefined;
    },
    on() { return () => {}; },
  } as never;

  const state = await CompanionState.open(ctx);
  const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
  cleanups.push(() => memory.close());
  const runtime = new CompanionRuntime(ctx, state, memory, 'app-clear-1', dataDir);
  const cfg = ConfigSchema({ appId: 'app-clear-1', appSecret: 'sec-1' });
  runtime.configureQQ(cfg);

  const manager = new SessionManager(ctx, agents as never, cfg, silentLogger, dataDir);
  cleanups.push(() => { void manager.disposeAll(); });

  let historyCleared = false;
  runtime.attachGateway(
    {
      manager,
      sender: { sendMarkdown: async () => ({}) },
      mediaSender: {} as never,
      sendMediaFile: async () => ({ outcome: 'sent' }),
      mediaRoot: join(dataDir, 'qq-media'),
    },
    'app-clear-1',
  );

  const distiller = new MemoryDistiller({
    ctx,
    engine: memory,
    logger: silentLogger,
    getSettings: () => state.settings,
  });
  runtime.distiller = distiller;
  cleanups.push(() => { void distiller.dispose(); });

  const life = new LifeCoordinator({
    ctx,
    runtime,
    logger: silentLogger,
    composeSetup: async () => ({}),
  });
  cleanups.push(() => { void life.dispose(); });

  let registeredHandler: ((req: unknown, res: unknown) => Promise<void>) | undefined;
  const disposeRoutes = registerCompanionApiRoutes({
    ctx,
    server: {
      register(route) {
        registeredHandler = route.handler as typeof registeredHandler;
        return () => {};
      },
    },
    runtime,
    distiller,
    clearHistory: () => { historyCleared = true; },
    memes: {} as never,
    personaPhoto: { get: () => undefined } as never,
    images: {} as never,
    deployments: {} as never,
    life,
    backup: {} as never,
  });
  cleanups.push(disposeRoutes);

  async function callPost(subPath: string, body: Record<string, unknown>) {
    const req = Readable.from([Buffer.from(JSON.stringify(body), 'utf8')]) as unknown as {
      url: string;
      method: string;
    };
    req.url = `${COMPANION_API_PATH}${subPath}`;
    req.method = 'POST';

    let statusCode = 200;
    let payload = '';
    const res = {
      writeHead(code: number) { statusCode = code; },
      end(chunk?: unknown) { payload = typeof chunk === 'string' ? chunk : Buffer.isBuffer(chunk) ? chunk.toString('utf8') : ''; },
    };
    await registeredHandler!(req, res);
    return { status: statusCode, json: JSON.parse(payload) };
  }

  return { state, memory, runtime, manager, dataDir, callPost, wasHistoryCleared: () => historyCleared };
}

describe('api/routes POST /data/clear', () => {
  it('clears conversations, knowledge base, people, and media cache while preserving all config', async () => {
    const h = await createClearHarness();

    // Configure settings + model prefs + persona asset (must be preserved)
    await h.state.updateIdentity({
      expected_revision: 0,
      reason: '自定义测试人设',
      name: '小胖鲸',
      mood: '超开心',
    });
    await h.state.patchSettings({
      security: { administrators: ['admin-open-1'] },
      rotation: { groupIntervalHours: 12 },
      life: { enabled: true, interests: '去海边发呆' },
    });
    h.manager.modelResolver.setOverride('any', { provider: 'deepseek-account', model: 'deepseek-chat' });
    await h.manager.setPresetOverride('group', 'g1', 'default').catch(() => {});
    h.manager.modelResolver.setSessionId('qqbot:app-clear-1:group:g1', '11111111-1111-1111-1111-111111111111');

    const personaDir = join(h.dataDir, 'persona');
    mkdirSync(personaDir, { recursive: true });
    const personaFile = join(personaDir, 'avatar.png');
    writeFileSync(personaFile, Buffer.from('persona-keep'));

    // Populate runtime & knowledge data (must be cleared)
    const p1 = h.memory.observePerson({ appId: 'app-clear-1', scope: 'group', openId: 'u-1', rawName: '阿明' });
    h.memory.observeGroupMember({ appId: 'app-clear-1', groupOpenId: 'g1', memberOpenId: 'u-1', personId: p1.id, displayName: '阿明' });
    h.memory.addMemory({ kind: 'fact', content: '阿明住在杭州', subjectPersonId: p1.id });
    h.memory.recordTurn({
      conversationKey: 'qq:app-clear-1:group:g1',
      conversationLabel: '群聊 g1',
      scope: 'group',
      peerId: 'g1',
      speakerPersonIds: [p1.id],
      speakerName: '阿明',
      userText: '晚安',
      assistantText: '晚安呀',
    });
    h.memory.saveHandover({
      conversationKey: 'qq:app-clear-1:group:g1',
      conversationLabel: '群聊 g1',
      scope: 'group',
      peerId: 'g1',
      summary: '刚才在道晚安',
      ongoingTopics: ['晚安'],
      openLoops: [],
      recentExcerpt: '阿明：晚安',
      reason: 'manual_ui',
      messageCount: 2,
      tokenCount: 100,
      rotatedAt: Date.now(),
    });
    h.memory.recordProactiveMessage({
      conversationKey: 'qq:app-clear-1:group:g1',
      scope: 'group',
      peerId: 'g1',
      sourceKind: 'life',
      mediaKind: 'text',
      content: '刚才自主发的消息',
    });
    await h.state.bind({
      key: 'qq:app-clear-1:group:g1',
      appId: 'app-clear-1',
      scope: 'group',
      peerId: 'g1',
      sessionId: '11111111-1111-1111-1111-111111111111',
    });
    await h.state.putEffect('eff-1', { status: 'succeeded', kind: 'text', target: 'qq:app-clear-1:group:g1', createdAt: Date.now() });
    await h.state.updateLife((cur) => ({ ...cur, sessionId: 'life-test-1', summary: '刚才在摸鱼' }));

    const mediaDir = join(h.dataDir, 'qq-media', 'sub');
    mkdirSync(mediaDir, { recursive: true });
    writeFileSync(join(mediaDir, 'temp.jpg'), Buffer.from('cache'));

    const res = await h.callPost('/data/clear', {
      conversations: true,
      knowledge: true,
      people: true,
      mediaCache: true,
    });

    expect(res.status).toBe(200);
    expect(res.json.ok).toBe(true);
    expect(res.json.cleared).toMatchObject({
      bindings: 1,
      conversations: 1,
      effects: 1,
      memories: 1,
      episodes: 1,
      pendingTurns: 2,
      handovers: 1,
      people: 1,
      groupMembers: 1,
      mediaFiles: 1,
    });
    expect(h.wasHistoryCleared()).toBe(true);
    expect(h.memory.stats()).toEqual({
      peopleCount: 0,
      memoryCount: 0,
      episodeCount: 0,
      pendingTurns: 0,
      handoverCount: 0,
    });
    expect(h.memory.listGroupMembers()).toHaveLength(0);
    expect(h.memory.listPendingProactiveMessages('qq:app-clear-1:group:g1')).toHaveLength(0);
    expect(h.state.conversations()).toHaveLength(0);
    expect(h.state.bindings()).toHaveLength(0);
    expect(h.state.life.summary).toBe('');
    expect(h.state.life.sessionId).toBeUndefined();
    expect(h.manager.modelResolver.getSessionId('qqbot:app-clear-1:group:g1')).toBeUndefined();

    // Verify all config & assets preserved
    expect(h.state.identity.name).toBe('小胖鲸');
    expect(h.state.identity.revision).toBe(1);
    expect(h.state.settings.security.administrators).toEqual(['admin-open-1']);
    expect(h.state.settings.rotation.groupIntervalHours).toBe(12);
    expect(h.state.settings.life.enabled).toBe(true);
    expect(h.state.settings.life.interests).toBe('去海边发呆');
    expect(h.manager.modelResolver.getEffectiveRoute()).toEqual({ provider: 'deepseek-account', model: 'deepseek-chat' });
    expect(existsSync(personaFile)).toBe(true);
    expect(readFileSync(personaFile, 'utf8')).toBe('persona-keep');
  });

  it('supports selective clearing (e.g. knowledge only while preserving people profiles)', async () => {
    const h = await createClearHarness();
    const friend = h.memory.observePerson({ appId: 'app-clear-1', scope: 'c2c', openId: 'u-2', rawName: '小张' });
    h.memory.addMemory({ kind: 'preference', content: '小张喜欢喝乌龙茶', subjectPersonId: friend.id });

    const res = await h.callPost('/data/clear', {
      conversations: false,
      knowledge: true,
      people: false,
      mediaCache: false,
    });

    expect(res.status).toBe(200);
    expect(res.json.cleared.memories).toBe(1);
    expect(res.json.cleared.people).toBe(0);
    expect(h.memory.stats().memoryCount).toBe(0);
    expect(h.memory.listPeople()).toHaveLength(1);
    expect(h.memory.listPeople()[0]!.displayName).toBe('小张');
  });
});

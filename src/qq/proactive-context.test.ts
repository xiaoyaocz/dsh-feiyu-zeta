import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { GroupHistoryStore } from './history-store.ts';
import { processInboundBatch } from './inbound.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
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

describe('qq/proactive-context', () => {
  it('injects pending proactive messages into the next inbound C2C/group turn once and deduplicates group history', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-proactive-'));
    tempDirs.push(dataDir);

    const followups: Array<{ content?: Array<{ type: string; text?: string }> }> = [];
    const fakeAgent = {
      id: 'sess-c2c-1',
      status: 'idle',
      session: { id: 'sess-c2c-1', snapshotEvents: () => [] },
      followup(msg: { content?: Array<{ type: string; text?: string }> }) {
        followups.push(msg);
      },
      cancel() {},
      async whenIdle() {},
    };

    const ctx = {
      storageDomain: createFakeStorageDomain(),
      tools: { register() {}, guard() { return () => {}; } },
      get: () => undefined,
      on() { return () => {}; },
    } as never;

    const state = await CompanionState.open(ctx);
    const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
    const runtime = new CompanionRuntime(ctx, state, memory, 'app-p1', dataDir);
    const config = ConfigSchema({});
    runtime.configureQQ(config);

    try {
      const history = new GroupHistoryStore(20);
      const fakeRecord = {
        sessionKey: 'qqbot:app-p1:c2c:friend-1',
        sessionId: 'sess-c2c-1',
        agent: fakeAgent as never,
        handle: { agent: fakeAgent as never, dispose: async () => {} },
        replyTarget: { scope: 'c2c' as const, targetId: 'friend-1', msgId: 'm1' },
        scope: 'c2c' as const,
        peerId: 'friend-1',
        senderId: 'friend-1',
        lastActivity: Date.now(),
      };

      const fakeManager = {
        getStatus: () => ({ active: true, messageCount: 2 }),
        getOrCreate: async () => fakeRecord,
        currentModel: () => undefined,
        getEffectiveModel: () => undefined,
      } as never;

      const fakeOutbound = {
        waitForTurnDelivery: async () => '收到',
      } as never;

      // Proactive message from Autonomous Life before user says "ok"
      const pm = memory.recordProactiveMessage({
        conversationKey: 'qq:app-p1:c2c:friend-1',
        scope: 'c2c',
        peerId: 'friend-1',
        sourceKind: 'life',
        mediaKind: 'text',
        content: '报个小故障：我刚才自己试着生图失败了',
      });

      await processInboundBatch(
        {
          key: 'c2c:friend-1',
          scope: 'c2c',
          peerId: 'friend-1',
          items: [
            {
              scope: 'c2c',
              peerId: 'friend-1',
              senderId: 'friend-1',
              senderName: '橙子',
              msgId: 'msg-ok-1',
              text: 'ok',
              mentionedBot: true,
              attachments: [],
              replyTarget: { scope: 'c2c', targetId: 'friend-1', msgId: 'msg-ok-1' },
              receivedAt: Date.now(),
            },
          ],
        },
        {
          ctx,
          config,
          runtime,
          manager: fakeManager,
          outbound: fakeOutbound,
          history,
          sendQuickReply: async () => {},
        },
      );

      expect(followups).toHaveLength(1);
      const firstText = followups[0]!.content!.find((b) => b.type === 'text')?.text ?? '';
      expect(firstText).toContain('你刚才主动给这里发过以下消息');
      expect(firstText).toContain('报个小故障：我刚才自己试着生图失败了');
      expect(firstText).toContain('ok');
      expect(memory.listPendingProactiveMessages('qq:app-p1:c2c:friend-1')).toHaveLength(0);
      expect(memory.listRecentProactiveMessages('qq:app-p1:c2c:friend-1')).toHaveLength(1);

      // Next user message must NOT re-inject already-delivered proactive message
      await processInboundBatch(
        {
          key: 'c2c:friend-1',
          scope: 'c2c',
          peerId: 'friend-1',
          items: [
            {
              scope: 'c2c',
              peerId: 'friend-1',
              senderId: 'friend-1',
              senderName: '橙子',
              msgId: 'msg-next-2',
              text: '再聊聊别的',
              mentionedBot: true,
              attachments: [],
              replyTarget: { scope: 'c2c', targetId: 'friend-1', msgId: 'msg-next-2' },
              receivedAt: Date.now(),
            },
          ],
        },
        {
          ctx,
          config,
          runtime,
          manager: fakeManager,
          outbound: fakeOutbound,
          history,
          sendQuickReply: async () => {},
        },
      );

      const secondText = followups[1]!.content!.find((b) => b.type === 'text')?.text ?? '';
      expect(secondText).not.toContain('你刚才主动给这里发过以下消息');
      expect(secondText).toBe('再聊聊别的');

      // Group turn: ensure proactive-<id> pushed to GroupHistoryStore is NOT duplicated alongside pending block
      const gm = memory.recordProactiveMessage({
        conversationKey: 'qq:app-p1:group:g-1',
        scope: 'group',
        peerId: 'g-1',
        sourceKind: 'life',
        mediaKind: 'text',
        content: '大家晚好呀',
      });
      history.push('g-1', {
        msgId: `proactive-${gm.id}`,
        senderId: 'app-p1',
        senderName: '大肥鱼',
        content: '大家晚好呀',
        timestamp: gm.sentAt,
        mentionedBot: false,
        isBot: true,
      });

      await processInboundBatch(
        {
          key: 'group:g-1',
          scope: 'group',
          peerId: 'g-1',
          items: [
            {
              scope: 'group',
              peerId: 'g-1',
              senderId: 'friend-1',
              senderName: '橙子',
              msgId: 'msg-g-1',
              text: '晚好',
              mentionedBot: true,
              attachments: [],
              replyTarget: { scope: 'group', targetId: 'g-1', msgId: 'msg-g-1' },
              receivedAt: Date.now(),
            },
          ],
        },
        {
          ctx,
          config,
          runtime,
          manager: fakeManager,
          outbound: fakeOutbound,
          history,
          sendQuickReply: async () => {},
        },
      );

      const groupText = followups[2]!.content!.find((b) => b.type === 'text')?.text ?? '';
      expect(groupText).toContain('你主动发过：大家晚好呀');
      expect(groupText.match(/大家晚好呀/g)?.length).toBe(1);
      expect(pm.id).toBeTruthy();
    } finally {
      memory.close();
    }
  });
});

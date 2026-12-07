import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import type { SessionRecord } from '../core/session-types.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { isTurnClosureStub, OutboundCoordinator, selectTurnOutboundText } from './outbound.ts';
import { ReplyLimiter, TargetCache } from './reply-control.ts';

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
            put: async (k: string, v: unknown) => {
              tbl.set(k, structuredClone(v));
            },
            update: async (k: string, fn: (cur: unknown) => unknown) => {
              const next = structuredClone(fn(tbl.get(k)));
              tbl.set(k, next);
              return next;
            },
            entries: () => tbl.entries(),
            keys: () => tbl.keys(),
            delete: async (k: string) => {
              tbl.delete(k);
            },
          };
        },
        close: async () => {},
      };
    },
  };
}

function setupHarness(options?: { streaming?: boolean }) {
  const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-outbound-dedup-'));
  tempDirs.push(dataDir);

  const listeners = new Map<string, Array<(...args: unknown[]) => unknown>>();
  const ctx = {
    storageDomain: createFakeStorageDomain(),
    tools: {
      register() {
        return () => {};
      },
      guard() {
        return () => {};
      },
    },
    get() {
      return undefined;
    },
    on(event: string, fn: (...args: unknown[]) => unknown) {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
      return () => {
        const cur = listeners.get(event);
        if (cur) {
          const idx = cur.indexOf(fn);
          if (idx >= 0) cur.splice(idx, 1);
        }
      };
    },
  } as unknown as Context;

  const emit = (event: string, ...args: unknown[]) => {
    for (const fn of [...(listeners.get(event) ?? [])]) {
      fn(...args);
    }
  };

  return { dataDir, ctx, emit };
}

async function createRuntimeAndOutbound(options?: { streaming?: boolean }) {
  const { dataDir, ctx, emit } = setupHarness(options);
  const state = await CompanionState.open(ctx);
  await state.patchSettings({
    conversations: { allowCrossSend: true, allowCrossRead: true },
  });
  const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
  const runtime = new CompanionRuntime(ctx, state, memory, 'app-dedup', dataDir);
  const config = ConfigSchema({
    streaming: options?.streaming ?? false,
    multiBubble: true,
  });
  runtime.configureQQ(config);

  const gatewaySent: Array<{ scope: string; targetId: string; content: string }> = [];
  const currentChatToolEvents: Array<{ scope: string; peerId: string; text: string; msgId?: string }> = [];
  const botSent: Array<{ scope: string; targetId: string; text: string }> = [];
  const botReplyEvents: Array<{ scope: string; peerId: string; text: string; msgId?: string }> = [];
  const streamOpens: Array<{ scope: string; targetId: string }> = [];

  const groupAgent = {
    id: 'sess-group-1',
    status: 'idle' as const,
    session: { id: 'sess-group-1', snapshotEvents: () => [] },
    cancel() {},
    async whenIdle() {},
  };
  const groupRecord: SessionRecord = {
    sessionKey: 'qqbot:app-dedup:group:g1',
    sessionId: 'sess-group-1',
    agent: groupAgent as never,
    handle: { agent: groupAgent as never, dispose: async () => {} },
    replyTarget: { scope: 'group', targetId: 'g1', msgId: 'msg-in-g1' },
    scope: 'group',
    peerId: 'g1',
    senderId: 'user-1',
    lastActivity: Date.now(),
  };

  const c2cAgent = {
    id: 'sess-c2c-1',
    status: 'idle' as const,
    session: { id: 'sess-c2c-1', snapshotEvents: () => [] },
    cancel() {},
    async whenIdle() {},
  };
  const c2cRecord: SessionRecord = {
    sessionKey: 'qqbot:app-dedup:c2c:u1',
    sessionId: 'sess-c2c-1',
    agent: c2cAgent as never,
    handle: { agent: c2cAgent as never, dispose: async () => {} },
    replyTarget: { scope: 'c2c', targetId: 'u1', msgId: 'msg-in-u1' },
    scope: 'c2c',
    peerId: 'u1',
    senderId: 'u1',
    lastActivity: Date.now(),
  };

  const records = new Map<string, SessionRecord>([
    [groupRecord.sessionId, groupRecord],
    [c2cRecord.sessionId, c2cRecord],
  ]);

  const fakeManager = {
    findBySessionId: (id: string) => records.get(id),
    exportMarkdown: () => '',
  };

  const fakeBot = {
    async sendText(target: { scope: string; targetId: string }, text: string) {
      botSent.push({ scope: target.scope, targetId: target.targetId, text });
      return { id: `bot-msg-${botSent.length}` };
    },
    openStream(opts: { target: { scope: string; targetId: string } }) {
      streamOpens.push({ scope: opts.target.scope, targetId: opts.target.targetId });
      return {
        async update() {},
        async complete() {},
      };
    },
  };

  runtime.attachGateway(
    {
      manager: fakeManager as never,
      sender: {
        async sendMarkdown(target, content) {
          gatewaySent.push({ scope: target.scope, targetId: target.targetId, content });
          return { id: `tool-msg-${gatewaySent.length}` };
        },
      },
      mediaSender: {} as never,
      sendMediaFile: async () => ({ outcome: 'sent' }),
      mediaRoot: join(dataDir, 'qq-media'),
      onCurrentChatToolSent: (scope, peerId, text, msgId) => {
        currentChatToolEvents.push({ scope, peerId, text, msgId });
      },
    },
    'app-dedup',
  );

  await runtime.bindRecord(groupRecord);
  await runtime.bindRecord(c2cRecord);

  const outbound = new OutboundCoordinator({
    ctx,
    getBot: () => fakeBot as never,
    config,
    runtime,
    manager: fakeManager as never,
    limiter: new ReplyLimiter(),
    targetCache: new TargetCache(),
    onBotReply: (scope, peerId, text, msgId) => {
      botReplyEvents.push({ scope, peerId, text, msgId });
    },
  });
  outbound.start();

  const cleanup = () => {
    outbound.dispose();
    runtime.dispose();
    memory.close();
  };

  return {
    runtime,
    outbound,
    emit,
    groupRecord,
    c2cRecord,
    gatewaySent,
    currentChatToolEvents,
    botSent,
    botReplyEvents,
    streamOpens,
    cleanup,
  };
}

describe('qq/outbound-dedup', () => {
  it('suppresses final assistant reply when qq_send already sent to the current chat and strips ||| delimiters', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-1', text: '你为什么要回两次' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '你为什么要回两次', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 7 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '先说一下' },
              { type: 'tool-call', id: 'c1', name: 'qq_send', arguments: '{}' },
            ],
          },
        },
      });

      const sendResult = await h.runtime.sendText(
        h.groupRecord.agent,
        '我的锅，一句手滑发了两遍|||以后一次说完',
        'group:g1',
        ac.signal,
      );
      expect(sendResult.status).toBe('accepted');
      expect(sendResult.note).toContain('无需再重复');

      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'text', text: '我手滑了，同一个答案发了两遍。抱歉，以后一次说完。' }],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 7, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId);
      expect(h.gatewaySent).toHaveLength(1);
      expect(h.gatewaySent[0]?.content).toBe('我的锅，一句手滑发了两遍\n以后一次说完');
      expect(h.botSent).toHaveLength(0);
      expect(h.botReplyEvents).toHaveLength(0);
      expect(h.currentChatToolEvents).toHaveLength(1);
      expect(h.currentChatToolEvents[0]).toMatchObject({
        scope: 'group',
        peerId: 'g1',
        text: '我的锅，一句手滑发了两遍\n以后一次说完',
      });
      expect(delivered).toBe('我的锅，一句手滑发了两遍\n以后一次说完');

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('still delivers current-chat reply when qq_send targets a different conversation (cross-chat)', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.c2cRecord.agent,
        [{ senderId: 'u1', messageId: 'msg-c1', text: '帮我在群里发个通知' }],
        false,
        { conversationLabel: '私聊 u1', speakerPersonIds: [], queryText: '帮我在群里发个通知', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.c2cRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      await h.runtime.sendText(h.c2cRecord.agent, '群里通知一下', 'group:g1', ac.signal);

      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'text', text: '已经帮你发到群里啦' }],
          },
        },
      });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.c2cRecord.sessionId);
      expect(h.gatewaySent).toEqual([{ scope: 'group', targetId: 'g1', content: '群里通知一下' }]);
      expect(h.botSent).toEqual([{ scope: 'c2c', targetId: 'u1', text: '已经帮你发到群里啦' }]);
      expect(delivered).toBe('已经帮你发到群里啦');

      h.runtime.endRequest(h.c2cRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('ignores intermediate text paired with a tool-call when a later final assistant message exists', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-2', text: '答案选什么' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '答案选什么', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '我先查一下' },
              { type: 'tool-call', id: 'c-search', name: 'web_search', arguments: '{}' },
            ],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'text', text: '答案是 B。' }],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId);
      expect(h.botSent).toEqual([{ scope: 'group', targetId: 'g1', text: '答案是 B。' }]);
      expect(delivered).toBe('答案是 B。');

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('falls back to tool-call step text if turn ends normally with no final non-tool-call message', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-3', text: '发个图' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '发个图', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '发你一张图' },
              { type: 'tool-call', id: 'c-meme', name: 'meme_send', arguments: '{}' },
            ],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId);
      expect(h.botSent).toEqual([{ scope: 'group', targetId: 'g1', text: '发你一张图' }]);
      expect(delivered).toBe('发你一张图');

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('suppresses C2C streaming output after current-chat qq_send', async () => {
    const h = await createRuntimeAndOutbound({ streaming: true });
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.c2cRecord.agent,
        [{ senderId: 'u1', messageId: 'msg-c2', text: 'hello' }],
        false,
        { conversationLabel: '私聊 u1', speakerPersonIds: [], queryText: 'hello', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.c2cRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      await h.runtime.sendText(h.c2cRecord.agent, '先用 qq_send 回你了', 'c2c:u1', ac.signal);

      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'start' } });
      h.emit('agent/assistant-stream', {
        agent: h.c2cRecord.agent,
        frame: { type: 'chunk', chunk: { type: 'text-delta', text: '重复回复' } },
      });
      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'end' } });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '重复回复' }] } },
      });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.c2cRecord.sessionId);
      expect(h.streamOpens).toHaveLength(0);
      expect(h.botSent).toHaveLength(0);
      expect(h.gatewaySent).toEqual([{ scope: 'c2c', targetId: 'u1', content: '先用 qq_send 回你了' }]);
      expect(delivered).toBe('先用 qq_send 回你了');

      h.runtime.endRequest(h.c2cRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('preserves fenced code blocks while stripping prose ||| delimiters in qq_send', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-4', text: '代码里的竖线别吞' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '代码', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      await h.runtime.sendText(
        h.groupRecord.agent,
        '前一句|||后一句\n```ts\nconst x = a ||| b;\n```',
        'group:g1',
        ac.signal,
      );

      expect(h.gatewaySent[0]?.content).toBe('前一句\n后一句\n```ts\nconst x = a ||| b;\n```');
      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('delivers real tool-step reply when followed by meta-closure stub (Turn 11 repro)', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-t11', text: 'qwen4-35b什么水平' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: 'qwen4-35b什么水平', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 11 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              {
                type: 'text',
                text: 'qwen4 的规格我没实际看过，不敢乱报|||不过 35B-A3B 这种 MoE，跑起来只激活 3B 左右，速度不慢是真的',
              },
              { type: 'tool-call', id: 'c-bash-1', name: 'bash', arguments: '{"command":"echo check"}' },
            ],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'text', text: '（已回复，不多说第二遍。）' }],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 11, reason: { kind: 'completed' } },
      });

      const expected =
        'qwen4 的规格我没实际看过，不敢乱报\n不过 35B-A3B 这种 MoE，跑起来只激活 3B 左右，速度不慢是真的';
      const delivered = await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId);
      expect(h.botSent).toEqual([{ scope: 'group', targetId: 'g1', text: expected }]);
      expect(h.botReplyEvents).toHaveLength(1);
      expect(h.botReplyEvents[0]?.text).toBe(expected);
      expect(delivered).toBe(expected);

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('delivers real tool-step reply after earlier tool calls when followed by （已回复。） (Turn 12 repro)', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-t12', text: '？' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '？', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 12 } });
      // Step 1: web_search with no text
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'tool-call', id: 'c-search-12', name: 'web_search', arguments: '{}' }],
          },
        },
      });
      // Step 2: real answer + noop bash tool call
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              {
                type: 'text',
                text: '查了下，Qwen4-35B-A3B 是 12 月 4 号刚开源的，总参 35B、每次只激活 3B|||坑是它 4bit 量化最小也要 32G',
              },
              { type: 'tool-call', id: 'c-bash-12', name: 'bash', arguments: '{"command":"echo done"}' },
            ],
          },
        },
      });
      // Step 3: closure stub
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [{ type: 'text', text: '（已回复。）' }],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 12, reason: { kind: 'completed' } },
      });

      const expected =
        '查了下，Qwen4-35B-A3B 是 12 月 4 号刚开源的，总参 35B、每次只激活 3B\n坑是它 4bit 量化最小也要 32G';
      const delivered = await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId);
      expect(h.botSent).toEqual([{ scope: 'group', targetId: 'g1', text: expected }]);
      expect(h.botReplyEvents[0]?.text).toBe(expected);
      expect(delivered).toBe(expected);

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('handles unwrapped meta-closure stubs without breaking legitimate parenthetical emotes', async () => {
    const h = await createRuntimeAndOutbound();
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.groupRecord.agent,
        [{ senderId: 'user-1', messageId: 'msg-stub', text: '测试' }],
        true,
        { conversationLabel: '群 g1', speakerPersonIds: [], queryText: '测试', recentAttachmentPaths: [] },
        ac.signal,
      );

      // 1. Unwrapped meta-closure stub after tool-step text
      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '这是真正的答案' },
              { type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' },
            ],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '已回复，不再重复。' }] } },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });
      expect(await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId)).toBe('这是真正的答案');

      // 2. Single-step parenthetical emote must still be delivered
      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 2 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '（笑死）' }] } },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 2, reason: { kind: 'completed' } },
      });
      expect(await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId)).toBe('（笑死）');

      // 3. Multi-step where final step is a real parenthetical emote -> deliver Step 2, not "我先查一下"
      h.emit('session/event', { id: h.groupRecord.sessionId }, { type: 'turn/start', data: { turn: 3 } });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '我先查一下' },
              { type: 'tool-call', id: 'c2', name: 'web_search', arguments: '{}' },
            ],
          },
        },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '（笑死，根本查不到）' }] } },
      });
      h.emit('session/event', { id: h.groupRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 3, reason: { kind: 'completed' } },
      });
      expect(await h.outbound.waitForTurnDelivery(h.groupRecord.sessionId)).toBe('（笑死，根本查不到）');

      h.runtime.endRequest(h.groupRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('does not open a second C2C stream when step 2 emits a closure stub after step 1 streamed', async () => {
    const h = await createRuntimeAndOutbound({ streaming: true });
    try {
      const ac = new AbortController();
      const handle = h.runtime.beginRequest(
        h.c2cRecord.agent,
        [{ senderId: 'u1', messageId: 'msg-s1', text: 'hi' }],
        false,
        { conversationLabel: '私聊 u1', speakerPersonIds: [], queryText: 'hi', recentAttachmentPaths: [] },
        ac.signal,
      );

      h.emit('session/event', { id: h.c2cRecord.sessionId }, { type: 'turn/start', data: { turn: 1 } });
      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'start' } });
      h.emit('agent/assistant-stream', {
        agent: h.c2cRecord.agent,
        frame: { type: 'chunk', chunk: { type: 'text-delta', text: '正式回复内容' } },
      });
      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'end' } });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'text', text: '正式回复内容' },
              { type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' },
            ],
          },
        },
      });

      // Step 2 attempts another stream for "（已回复。）"
      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'start' } });
      h.emit('agent/assistant-stream', {
        agent: h.c2cRecord.agent,
        frame: { type: 'chunk', chunk: { type: 'text-delta', text: '（已回复。）' } },
      });
      h.emit('agent/assistant-stream', { agent: h.c2cRecord.agent, frame: { type: 'end' } });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'assistant/message',
        data: { message: { content: [{ type: 'text', text: '（已回复。）' }] } },
      });
      h.emit('session/event', { id: h.c2cRecord.sessionId }, {
        type: 'turn/end',
        data: { turn: 1, reason: { kind: 'completed' } },
      });

      const delivered = await h.outbound.waitForTurnDelivery(h.c2cRecord.sessionId);
      expect(h.streamOpens).toHaveLength(1);
      expect(h.botSent).toHaveLength(0);
      expect(delivered).toBe('正式回复内容');

      h.runtime.endRequest(h.c2cRecord.agent, handle);
    } finally {
      h.cleanup();
    }
  });

  it('classifies closure stubs and selects outbound steps accurately', () => {
    expect(isTurnClosureStub('（已回复。）')).toBe(true);
    expect(isTurnClosureStub('（已回复，不多说第二遍。）')).toBe(true);
    expect(isTurnClosureStub('(已经回复了)')).toBe(true);
    expect(isTurnClosureStub('已回复，不再重复。')).toBe(true);
    expect(isTurnClosureStub('Already replied.')).toBe(true);

    expect(isTurnClosureStub('（笑死）')).toBe(false);
    expect(isTurnClosureStub('（笑死，根本查不到）')).toBe(false);
    expect(isTurnClosureStub('答案是 B')).toBe(false);
    expect(isTurnClosureStub('（不过我觉得可以试试 Qwen4）')).toBe(false);

    expect(
      selectTurnOutboundText(
        [
          { text: '我先查一下', hadToolCalls: true },
          { text: '查到了，是 12 月 4 日开源的', hadToolCalls: false },
        ],
        true,
      ),
    ).toBe('查到了，是 12 月 4 日开源的');

    expect(
      selectTurnOutboundText(
        [
          { text: '这是正文', hadToolCalls: true },
          { text: '（已回复。）', hadToolCalls: false },
        ],
        true,
      ),
    ).toBe('这是正文');

    expect(selectTurnOutboundText([{ text: '出错前中途话', hadToolCalls: true }], false)).toBeUndefined();
  });
});

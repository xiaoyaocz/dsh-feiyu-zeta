import type { Context } from '@deepseek-ai/cordis';
import type { QQBot, StreamSession } from '@tencent-connect/qqbot-nodejs';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { SessionEventLike } from '../core/session-types.ts';
import { registerJsonTool } from '../shared/tool-output.ts';
import type { Logger, ReplyTarget } from '../types.ts';
import { OutboundBuffer } from './outbound-buffer.ts';
import { chunkMarkdownText, type ReplyLimiter, type TargetCache } from './reply-control.ts';

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractTextBlocks(content: unknown): string {
  if (!Array.isArray(content)) return '';
  return content
    .filter((b): b is { type: string; text?: string } => !!b && typeof b === 'object' && (b as { type?: string }).type === 'text')
    .map((b) => b.text || '')
    .filter(Boolean)
    .join('\n')
    .trim();
}

function hasToolCallBlocks(content: unknown): boolean {
  if (!Array.isArray(content)) return false;
  return content.some((b) => {
    if (!b || typeof b !== 'object') return false;
    const type = (b as { type?: unknown }).type;
    return type === 'tool-call' || type === 'tool_use';
  });
}

export interface TurnTextStep {
  text: string;
  hadToolCalls: boolean;
}

const PURE_PARENTHETICAL_NOTE_RE = /^[（(【\[]([^）)】\]]{1,60})[）)】\]]$/u;

const PARENTHETICAL_META_CUE_RE =
  /(?:已回复|已经回复|回复过|回过|已发|发过|已记|记下|跳过|不多说|不再|不重复|不用再|无需再|不插嘴|不发|不啰嗦|安静|沉默|闭嘴|旁观|围观|略过|收工|结束|完成|搞定|已处理|上面.{0,6}(?:说|回|答)|前面.{0,6}(?:说|回|答)|already\s+(?:replied|answered|sent)|no\s+(?:further|more)\s+repl(?:y|ies)|done|skipped|noop|silence|quiet)/iu;

const META_CLOSURE_CLAUSE_RE =
  /^(?:(?:上面|前面|刚才|本轮|这轮|刚刚)?(?:已经?|都)?(?:回复|回答|回过|发过|发出|发送|说完|答过|记下|记录|更新|保存|跳过|处理|搞定|完成|结束)(?:过|了|好了|完毕|完成)?|(?:不用|无需|不再|不必|别|不)(?:再)?(?:多说|重复|发|回复|插嘴|说话|补|啰嗦)[^。\n]{0,16}|(?:安静|沉默|闭嘴|旁观|围观|略过|收工|结束|完成|搞定|跳过)[^。\n]{0,12}|(?:already\s+(?:replied|answered|sent)|no\s+(?:further|more)\s+repl(?:y|ies)|done|skipped|noop|silence|quiet))$/iu;

export function isTurnClosureStub(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.includes('\n') || trimmed.length > 60) return false;
  const parenMatch = PURE_PARENTHETICAL_NOTE_RE.exec(trimmed);
  if (parenMatch) {
    return PARENTHETICAL_META_CUE_RE.test(parenMatch[1]!.trim());
  }
  const normalized = trimmed.replace(/[。！!?.…\s]+$/gu, '').trim();
  if (!normalized || normalized.length > 36) return false;
  const clauses = normalized.split(/[，,、；;：:—]+/u).map((c) => c.trim()).filter(Boolean);
  return clauses.length > 0 && clauses.every((clause) => META_CLOSURE_CLAUSE_RE.test(clause));
}

export function selectTurnOutboundText(steps: readonly TurnTextStep[], okReason: boolean): string | undefined {
  if (!steps.length) return undefined;
  if (steps.length === 1) {
    const only = steps[0]!;
    if (!only.hadToolCalls) return only.text;
    return okReason ? only.text : undefined;
  }

  const nonToolSteps = steps.filter((s) => !s.hadToolCalls);
  const toolSteps = steps.filter((s) => s.hadToolCalls);
  const substantiveToolSteps = toolSteps.filter((s) => !isTurnClosureStub(s.text));
  const hasPriorSubstantiveToolText = substantiveToolSteps.length > 0;

  const substantiveFinalSteps = hasPriorSubstantiveToolText
    ? nonToolSteps.filter((s) => !isTurnClosureStub(s.text))
    : nonToolSteps;

  if (substantiveFinalSteps.length > 0) {
    return substantiveFinalSteps.map((s) => s.text).join('\n').trim() || undefined;
  }

  if (okReason && substantiveToolSteps.length > 0) {
    return substantiveToolSteps[substantiveToolSteps.length - 1]!.text;
  }

  return undefined;
}

export function registerChatSkipTool(runtime: CompanionRuntime): void {
  registerJsonTool(runtime.ctx, {
    name: 'chat_skip',
    description: '在群聊中觉得当前消息不需要回复时，调用此工具保持沉默（调用后本轮不再发送任何文字或媒体）。',
    parameters: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: '可选：简单说明为什么不插话' },
      },
    },
    execute: (_args: { reason?: string }, exec: { agent: unknown }) => {
      return runtime.skipGroupTurn(exec.agent);
    },
  });
}

interface TurnDeliveryState {
  buffer: OutboundBuffer;
  steps: TurnTextStep[];
  deliveredTexts: string[];
  stream?: StreamSession;
  streamText: string;
  streamCompletedText: string;
  flushPromise?: Promise<void>;
  waiters: Array<() => void>;
}

export class OutboundCoordinator {
  private readonly turns = new Map<string, TurnDeliveryState>();
  private readonly disposers: Array<() => void> = [];

  constructor(
    private readonly options: {
      ctx: Context;
      bot?: QQBot;
      getBot?: () => QQBot | undefined;
      config: ImQQBotConfig;
      runtime: CompanionRuntime;
      manager: SessionManager;
      limiter: ReplyLimiter;
      targetCache: TargetCache;
      logger?: Logger;
      onBotReply?: (scope: 'c2c' | 'group', peerId: string, text: string, msgId?: string) => void;
    },
  ) {}

  private activeBot(): QQBot | undefined {
    return this.options.getBot?.() ?? this.options.bot;
  }

  start(): void {
    const on = (event: string, listener: (...args: unknown[]) => unknown) => {
      const dispose = (this.options.ctx as unknown as {
        on(e: string, fn: (...args: unknown[]) => unknown, opts?: { global?: boolean }): () => void;
      }).on(event, listener, { global: true });
      if (typeof dispose === 'function') this.disposers.push(dispose);
    };

    on('session/event', (rawSession, rawEvent) => {
      const session = rawSession as { id?: string; header?: { id?: string } } | undefined;
      const sessionId = session?.id ?? session?.header?.id;
      const event = rawEvent as SessionEventLike | undefined;
      if (!sessionId || !event) return;
      const record = this.options.manager.findBySessionId(sessionId);
      if (!record) return;

      const state = this.ensureTurnState(sessionId);

      if (event.type === 'turn/start') {
        state.buffer.clear();
        state.steps.length = 0;
        state.deliveredTexts.length = 0;
        state.stream = undefined;
        state.streamText = '';
        state.streamCompletedText = '';
        state.flushPromise = undefined;
        return;
      }

      if (event.type === 'assistant/message') {
        const msg = event.data?.message ?? event.message;
        const text = extractTextBlocks(msg?.content);
        if (!text) return;
        state.steps.push({
          text,
          hadToolCalls: hasToolCallBlocks(msg?.content),
        });
        return;
      }

      if (this.options.config.showToolResults && event.type === 'tool/result') {
        const toolName = typeof event.data?.toolName === 'string' ? event.data.toolName : '';
        if (toolName && toolName !== 'chat_skip') {
          this.options.logger?.debug(`[qq/outbound] ${sessionId} tool/result ${toolName}`);
        }
        return;
      }

      if (event.type === 'turn/end') {
        const reason = event.data?.reason as { kind?: string; error?: { message?: string }; failure?: { message?: string }; message?: string } | undefined;
        const okReason = !reason?.kind || reason.kind === 'stop' || reason.kind === 'completed' || reason.kind === 'end' || reason.kind === 'done';
        const errMsg = reason?.error?.message || reason?.failure?.message || (!okReason ? reason?.message : undefined);
        if (errMsg) {
          this.options.logger?.error(`[qq/outbound] 回合结束异常 (${sessionId}): ${errMsg}`);
        }
        state.flushPromise = this.flushTurn(sessionId, state, okReason).finally(() => {
          const resolvers = state.waiters.splice(0, state.waiters.length);
          for (const resolve of resolvers) resolve();
        });
      }
    });

    on('agent/assistant-stream', (rawPayload) => {
      const payload = rawPayload as {
        agent?: { session?: { id?: string } };
        frame?: {
          type: 'start' | 'chunk' | 'end';
          chunk?: { type?: string; text?: string };
        };
      } | undefined;
      const sid = payload?.agent?.session?.id;
      const frame = payload?.frame;
      if (!sid || !frame) return;
      const record = this.options.manager.findBySessionId(sid);
      if (!record) return;
      if (!this.options.config.streaming || record.scope !== 'c2c') return;

      const state = this.ensureTurnState(sid);
      if (frame.type === 'start') {
        state.streamText = '';
        if (
          this.options.runtime.isGroupSkipped(record.agent) ||
          this.options.runtime.hasDeliveredCurrentChatViaTool(record.agent) ||
          Boolean(state.streamCompletedText)
        ) {
          state.stream = undefined;
          return;
        }
        const bot = this.activeBot();
        if (!bot) {
          state.stream = undefined;
          return;
        }
        try {
          const target = this.options.targetCache.resolve(record.replyTarget, this.options.limiter);
          state.stream = bot.openStream({
            target,
            eventId: target.msgId ? undefined : (record.replyTarget as ReplyTarget).eventId,
          });
        } catch {
          state.stream = undefined;
        }
        return;
      }

      if (frame.type === 'chunk' && frame.chunk?.type === 'text-delta' && frame.chunk.text && state.stream) {
        state.streamText += frame.chunk.text;
        void state.stream.update(state.streamText).catch(() => {});
        return;
      }

      if (frame.type === 'end' && state.stream) {
        const finalStream = state.stream;
        state.stream = undefined;
        if (state.streamText.trim()) {
          state.streamCompletedText = state.streamText.trim();
          void finalStream.update(state.streamCompletedText).then(() => finalStream.complete()).catch(() => {});
        }
      }
    });

    on('agent/error', (rawPayload) => {
      const payload = rawPayload as { agent?: { session?: { id?: string } }; error?: unknown } | undefined;
      const sid = payload?.agent?.session?.id;
      if (!sid) return;
      const record = this.options.manager.findBySessionId(sid);
      if (!record) return;
      const msg = payload?.error instanceof Error ? payload.error.message : String(payload?.error || 'unknown error');
      this.options.logger?.error(`[qq/outbound] Agent 错误 (${sid}): ${msg}`);
    });
  }

  private ensureTurnState(sessionId: string): TurnDeliveryState {
    let state = this.turns.get(sessionId);
    if (!state) {
      state = {
        buffer: new OutboundBuffer(),
        steps: [],
        deliveredTexts: [],
        streamText: '',
        streamCompletedText: '',
        waiters: [],
      };
      this.turns.set(sessionId, state);
    }
    return state;
  }

  private async flushTurn(sessionId: string, state: TurnDeliveryState, okReason = true): Promise<void> {
    const record = this.options.manager.findBySessionId(sessionId);
    if (!record) {
      state.buffer.clear();
      state.steps.length = 0;
      state.deliveredTexts.length = 0;
      state.stream = undefined;
      state.streamText = '';
      state.streamCompletedText = '';
      return;
    }

    if (this.options.runtime.isGroupSkipped(record.agent)) {
      state.buffer.clear();
      state.steps.length = 0;
      state.deliveredTexts.length = 0;
      state.stream = undefined;
      state.streamText = '';
      state.streamCompletedText = '';
      return;
    }

    if (this.options.runtime.hasDeliveredCurrentChatViaTool(record.agent)) {
      state.buffer.clear();
      state.steps.length = 0;
      state.deliveredTexts.length = 0;
      state.stream = undefined;
      state.streamText = '';
      state.streamCompletedText = '';
      return;
    }

    if (state.stream) {
      try {
        const streamFinal = state.streamText.trim();
        if (streamFinal) {
          await state.stream.update(streamFinal);
          await state.stream.complete();
          state.streamCompletedText = streamFinal;
          state.deliveredTexts.push(streamFinal);
          this.options.runtime.noteReplyDelivered(record.agent, undefined, streamFinal);
          this.options.onBotReply?.(record.scope, record.peerId, streamFinal);
        }
      } catch (err) {
        this.options.logger?.warn(`[qq/outbound] 完成流式发送失败: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        state.stream = undefined;
      }
      state.steps.length = 0;
      state.buffer.clear();
      return;
    }

    // If streaming already sent final text, skip duplicate buffered send.
    const completedStreamText = state.streamCompletedText || state.streamText.trim();
    if (this.options.config.streaming && record.scope === 'c2c' && completedStreamText) {
      state.deliveredTexts.push(completedStreamText);
      this.options.runtime.noteReplyDelivered(record.agent, undefined, completedStreamText);
      this.options.onBotReply?.(record.scope, record.peerId, completedStreamText);
      state.steps.length = 0;
      state.buffer.clear();
      return;
    }

    const selectedText = selectTurnOutboundText(state.steps, okReason);
    state.steps.length = 0;

    const bot = this.activeBot();
    if (!bot) {
      this.options.logger?.warn(`[qq/outbound] 尚未连接 QQ 网关，跳过发送 (${record.scope}:${record.peerId})`);
      state.buffer.clear();
      return;
    }

    if (!selectedText) {
      state.buffer.clear();
      return;
    }

    state.buffer.push(selectedText);

    const chatCfg = this.options.runtime.disposed || this.options.runtime.state.closed
      ? undefined
      : this.options.runtime.state.settings.chat;
    const allowMulti = this.options.config.multiBubble && (chatCfg?.multiBubble ?? true);
    const splitBubblesEnabled = record.scope === 'group'
      ? allowMulti && (chatCfg?.groupMultiBubble ?? false)
      : allowMulti && !this.options.config.streaming;
    const maxBubbles = record.scope === 'group' ? 2 : 4;
    const bubbles = state.buffer.drain(splitBubblesEnabled, maxBubbles);
    if (!bubbles.length) return;

    const sentBubbles: string[] = [];
    let lastSentMsgId: string | undefined;
    for (let bi = 0; bi < bubbles.length; bi += 1) {
      const bubble = bubbles[bi]!;
      if (this.options.runtime.hasDeliveredText(record.agent, bubble)) continue;

      const chunks = chunkMarkdownText(bubble, this.options.config.textChunkLimit);
      for (const chunk of chunks) {
        const target = this.options.targetCache.resolve(record.replyTarget, this.options.limiter);
        try {
          if (target.msgId) this.options.limiter.consume(target.msgId);
          const receipt = await bot.sendText({ scope: target.scope, targetId: target.targetId, msgId: target.msgId }, chunk) as
            | { id?: string }
            | undefined;
          if (receipt?.id) lastSentMsgId = receipt.id;
        } catch (error) {
          this.options.logger?.error(`[qq/outbound] sendText 失败 (${record.scope}:${record.peerId}): ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      this.options.runtime.noteReplyDelivered(record.agent, undefined, bubble);
      sentBubbles.push(bubble);

      if (bi < bubbles.length - 1) {
        const jitter = 350 + Math.floor(Math.random() * 280);
        await delay(jitter).catch(() => {});
      }
    }

    if (sentBubbles.length) {
      state.deliveredTexts.push(...sentBubbles);
      this.options.onBotReply?.(record.scope, record.peerId, sentBubbles.join('\n'), lastSentMsgId);
    }
  }

  async waitForTurnDelivery(sessionId: string, timeoutMs = 15_000): Promise<string> {
    const state = this.turns.get(sessionId);
    const record = this.options.manager.findBySessionId(sessionId);
    if (!state) {
      return record && this.options.runtime.hasDeliveredCurrentChatViaTool(record.agent)
        ? this.options.runtime.getDeliveredCurrentChatTexts(record.agent).join('\n').trim()
        : '';
    }
    if (state.flushPromise) {
      await Promise.race([
        state.flushPromise,
        delay(timeoutMs).catch(() => {}),
      ]);
    } else if (state.steps.length > 0 || state.buffer.peekJoined()) {
      await Promise.race([
        new Promise<void>((resolve) => state.waiters.push(resolve)),
        delay(3000).catch(() => {}),
      ]);
      const nextFlush = this.turns.get(sessionId)?.flushPromise;
      if (nextFlush) await nextFlush.catch(() => {});
    }
    const text = state.deliveredTexts.join('\n').trim();
    state.deliveredTexts.length = 0;
    if (text) return text;
    if (record && this.options.runtime.hasDeliveredCurrentChatViaTool(record.agent)) {
      return this.options.runtime.getDeliveredCurrentChatTexts(record.agent).join('\n').trim();
    }
    return '';
  }

  dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
    this.turns.clear();
  }
}

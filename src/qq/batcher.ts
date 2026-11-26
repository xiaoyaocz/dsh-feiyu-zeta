import type { ChatScope, Logger, QuotedAttachment, RawAttachment, ReplyTarget } from '../types.ts';

export interface QueuedInboundMessage {
  scope: ChatScope;
  peerId: string;
  senderId: string;
  senderName: string;
  msgId: string;
  eventId?: string;
  text: string;
  mentionedBot: boolean;
  attachments: RawAttachment[];
  quotedText?: string;
  quotedAttachments?: QuotedAttachment[];
  rawPayload?: unknown;
  replyTarget: ReplyTarget;
  receivedAt: number;
}

export interface InboundBatch {
  key: string;
  scope: ChatScope;
  peerId: string;
  items: QueuedInboundMessage[];
  replyTarget: ReplyTarget;
}

interface PendingBucket {
  items: QueuedInboundMessage[];
  timer?: ReturnType<typeof setTimeout>;
  processing: boolean;
  waiters: Array<() => void>;
}

export class InboundBatcher {
  private readonly buckets = new Map<string, PendingBucket>();

  constructor(
    private readonly options: {
      debounceMs?: number;
      maxQueue?: number;
      logger?: Logger;
      onBatch: (batch: InboundBatch) => Promise<void>;
    },
  ) {}

  enqueue(item: QueuedInboundMessage): { accepted: boolean; reason?: string } {
    const key = `${item.scope}:${item.peerId}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { items: [], processing: false, waiters: [] };
      this.buckets.set(key, bucket);
    }

    const maxQueue = Math.max(1, this.options.maxQueue ?? 20);
    if (bucket.items.length >= maxQueue) {
      return { accepted: false, reason: '当前会话消息排队过多，请稍后再发' };
    }

    bucket.items.push(item);
    if (bucket.timer) clearTimeout(bucket.timer);

    const delay = item.mentionedBot || item.scope === 'c2c'
      ? (this.options.debounceMs ?? 450)
      : Math.max(800, this.options.debounceMs ?? 450);

    bucket.timer = setTimeout(() => {
      bucket!.timer = undefined;
      void this.flushKey(key);
    }, delay);

    return { accepted: true };
  }

  private async flushKey(key: string): Promise<void> {
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.processing || !bucket.items.length) return;

    bucket.processing = true;
    try {
      while (bucket.items.length > 0) {
        const items = bucket.items.splice(0, bucket.items.length);
        const last = items[items.length - 1]!;
        await this.options.onBatch({
          key,
          scope: last.scope,
          peerId: last.peerId,
          items,
          replyTarget: last.replyTarget,
        });
      }
    } catch (error) {
      this.options.logger?.error(`[qq/batcher] 批处理失败 (${key}): ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      bucket.processing = false;
      const waiters = bucket.waiters.splice(0, bucket.waiters.length);
      for (const resolveWait of waiters) resolveWait();
      if (!bucket.items.length && !bucket.timer) {
        this.buckets.delete(key);
      }
    }
  }

  async drain(): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const [key, bucket] of this.buckets) {
      if (bucket.timer) {
        clearTimeout(bucket.timer);
        bucket.timer = undefined;
      }
      if (bucket.processing) {
        pending.push(new Promise<void>((r) => bucket.waiters.push(r)));
      } else if (bucket.items.length) {
        pending.push(this.flushKey(key));
      }
    }
    await Promise.all(pending);
  }

  dispose(): void {
    for (const bucket of this.buckets.values()) {
      if (bucket.timer) clearTimeout(bucket.timer);
      bucket.items.length = 0;
    }
    this.buckets.clear();
  }
}

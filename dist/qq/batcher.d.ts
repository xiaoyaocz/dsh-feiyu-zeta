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
    mentionedOtherOnly?: boolean;
    attachments: RawAttachment[];
    quotedText?: string;
    quotedAttachments?: QuotedAttachment[];
    rawPayload?: unknown;
    replyTarget: ReplyTarget;
    receivedAt: number;
    triggerReason?: 'mention' | 'reply_to_bot' | 'name_call' | 'bystander';
}
export interface InboundBatch {
    key: string;
    scope: ChatScope;
    peerId: string;
    items: QueuedInboundMessage[];
    replyTarget: ReplyTarget;
}
export interface BatchTimingConfig {
    c2cWaitMs: number;
    c2cMaxWaitMs: number;
    groupWaitMs: number;
    groupMentionWaitMs: number;
    groupMaxWaitMs: number;
}
export declare class InboundBatcher {
    private readonly options;
    private readonly buckets;
    constructor(options: {
        debounceMs?: number;
        resolveTiming?: () => Partial<BatchTimingConfig> | undefined;
        maxQueue?: number;
        logger?: Logger;
        onBatch: (batch: InboundBatch) => Promise<void>;
    });
    private resolveTiming;
    private scheduleFlush;
    enqueue(item: QueuedInboundMessage): {
        accepted: boolean;
        reason?: string;
    };
    takePendingPrefix(key: string, predicate: (item: QueuedInboundMessage) => boolean): QueuedInboundMessage[];
    private flushKey;
    drain(): Promise<void>;
    dispose(): void;
}
//# sourceMappingURL=batcher.d.ts.map
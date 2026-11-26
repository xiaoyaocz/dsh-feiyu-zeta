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
export declare class InboundBatcher {
    private readonly options;
    private readonly buckets;
    constructor(options: {
        debounceMs?: number;
        maxQueue?: number;
        logger?: Logger;
        onBatch: (batch: InboundBatch) => Promise<void>;
    });
    enqueue(item: QueuedInboundMessage): {
        accepted: boolean;
        reason?: string;
    };
    private flushKey;
    drain(): Promise<void>;
    dispose(): void;
}
//# sourceMappingURL=batcher.d.ts.map
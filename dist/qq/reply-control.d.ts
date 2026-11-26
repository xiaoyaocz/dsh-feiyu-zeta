import type { ChatScope, ReplyTarget } from '../types.ts';
export declare class ReplyLimiter {
    private readonly budgets;
    recordAvailable(msgId: string | undefined): void;
    canUseMsgId(msgId: string | undefined): boolean;
    consume(msgId: string | undefined): boolean;
    private prune;
}
export declare class TargetCache {
    private readonly latestMsg;
    private readonly latestEvent;
    private key;
    cacheMsgId(scope: ChatScope, targetId: string, msgId: string | undefined): void;
    cacheEventId(scope: ChatScope, targetId: string, eventId: string | undefined): void;
    resolve(target: ReplyTarget, limiter?: ReplyLimiter): ReplyTarget;
}
export declare function chunkMarkdownText(text: string, limit: number): string[];
//# sourceMappingURL=reply-control.d.ts.map
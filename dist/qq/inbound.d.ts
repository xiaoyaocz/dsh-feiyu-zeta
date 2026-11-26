import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { SessionRotator } from '../core/session-rotator.ts';
import type { Logger, ReplyTarget } from '../types.ts';
import type { InboundBatch, QueuedInboundMessage } from './batcher.ts';
import { type ApiGatewayLike } from './forwarded.ts';
import type { GroupHistoryStore } from './history-store.ts';
import type { OutboundCoordinator } from './outbound.ts';
export interface InboundDeps {
    ctx: Context;
    config: ImQQBotConfig;
    runtime: CompanionRuntime;
    manager: SessionManager;
    rotator?: SessionRotator;
    outbound: OutboundCoordinator;
    history: GroupHistoryStore;
    sendQuickReply: (target: ReplyTarget, text: string) => Promise<void>;
    resolveApiGateway?: () => ApiGatewayLike | undefined;
    takePendingPrefix?: (key: string, predicate: (item: QueuedInboundMessage) => boolean) => QueuedInboundMessage[];
    logger?: Logger;
}
export interface PendingFollowupContext {
    scope: 'c2c' | 'group';
    currentIsSingleAdmin: boolean;
    adminSenderId?: string;
    currentHasAdmin: boolean;
    mergeMixedGroup: boolean;
    isAdmin: (senderId: string) => boolean;
}
export declare function canAbsorbPendingFollowup(candidate: QueuedInboundMessage, context: PendingFollowupContext): boolean;
export declare function processInboundBatch(batch: InboundBatch, deps: InboundDeps): Promise<void>;
//# sourceMappingURL=inbound.d.ts.map
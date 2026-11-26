import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { SessionRotator } from '../core/session-rotator.ts';
import type { Logger, ReplyTarget } from '../types.ts';
import type { InboundBatch } from './batcher.ts';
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
    logger?: Logger;
}
export declare function processInboundBatch(batch: InboundBatch, deps: InboundDeps): Promise<void>;
//# sourceMappingURL=inbound.d.ts.map
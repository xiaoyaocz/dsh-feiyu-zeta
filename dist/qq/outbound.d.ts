import type { Context } from '@deepseek-ai/cordis';
import type { QQBot } from '@tencent-connect/qqbot-nodejs';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { Logger } from '../types.ts';
import { type ReplyLimiter, type TargetCache } from './reply-control.ts';
export interface TurnTextStep {
    text: string;
    hadToolCalls: boolean;
}
export declare function isTurnClosureStub(text: string): boolean;
export declare function selectTurnOutboundText(steps: readonly TurnTextStep[], okReason: boolean): string | undefined;
export declare function registerChatSkipTool(runtime: CompanionRuntime): void;
export declare class OutboundCoordinator {
    private readonly options;
    private readonly turns;
    private readonly disposers;
    constructor(options: {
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
    });
    private activeBot;
    start(): void;
    private ensureTurnState;
    private flushTurn;
    waitForTurnDelivery(sessionId: string, timeoutMs?: number): Promise<string>;
    dispose(): void;
}
//# sourceMappingURL=outbound.d.ts.map
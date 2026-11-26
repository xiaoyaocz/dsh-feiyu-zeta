import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { SessionRotator } from '../core/session-rotator.ts';
import type { ChatScope, Logger, ReplyTarget } from '../types.ts';
export interface CommandExecutionContext {
    scope: ChatScope;
    peerId: string;
    senderId: string;
    text: string;
    replyTarget: ReplyTarget;
}
export declare function isNaturalStopPhrase(text: string): boolean;
export declare function handleSlashCommand(cmdCtx: CommandExecutionContext, deps: {
    runtime: CompanionRuntime;
    manager: SessionManager;
    rotator?: SessionRotator;
    sendReply: (target: ReplyTarget, text: string) => Promise<void>;
    logger?: Logger;
}): Promise<boolean>;
//# sourceMappingURL=commands.d.ts.map
import type { InlineKeyboard, InteractionEvent } from '@tencent-connect/qqbot-nodejs';
import type { Logger, ReplyTarget } from '../types.ts';
export interface AskQuestionItem {
    id: string;
    question: string;
    options: Array<{
        label: string;
        value?: string;
        description?: string;
    }>;
    allowMultiple?: boolean;
}
export interface PendingInteractionResult {
    answers: Record<string, string[]>;
    timedOut?: boolean;
    cancelled?: boolean;
}
export interface ApprovalOutcome {
    approved: boolean;
    reason?: string;
}
export declare function encodeActionData(kind: 'q' | 'a', token: string, extra: string): string;
export declare function decodeActionData(data: string): {
    kind: 'q' | 'a';
    token: string;
    extra: string;
} | undefined;
export declare class QuestionChannel {
    private readonly sendKeyboard;
    private readonly timeoutMs;
    private readonly logger?;
    private readonly pending;
    constructor(sendKeyboard: (target: ReplyTarget, text: string, keyboard: InlineKeyboard) => Promise<void>, timeoutMs: number, logger?: Logger | undefined);
    ask(target: ReplyTarget, senderId: string, questions: AskQuestionItem[], signal?: AbortSignal): Promise<PendingInteractionResult>;
    handleInteraction(event: InteractionEvent): boolean;
    cancelPending(sessionKey: string): void;
    dispose(): void;
}
export declare class ApprovalChannel {
    private readonly sendKeyboard;
    private readonly timeoutMs;
    private readonly canApprove;
    private readonly logger?;
    private readonly pending;
    constructor(sendKeyboard: (target: ReplyTarget, text: string, keyboard: InlineKeyboard) => Promise<void>, timeoutMs: number, canApprove: (senderId?: string) => boolean, logger?: Logger | undefined);
    requestApproval(target: ReplyTarget, senderId: string, description: string, signal?: AbortSignal): Promise<ApprovalOutcome>;
    handleInteraction(event: InteractionEvent, operatorOpenId?: string): boolean;
    cancelPending(sessionKey: string): void;
    dispose(): void;
}
//# sourceMappingURL=interactions.d.ts.map
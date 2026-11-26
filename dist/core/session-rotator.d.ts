import { type MemoryDistiller } from '../memory/distiller.ts';
import type { ConversationHandoverRecord } from '../memory/engine.ts';
import type { ChatScope, Logger } from '../types.ts';
import { type CompanionRuntime } from './runtime.ts';
import type { SessionManager } from './session-manager.ts';
import { type RotationSettings } from './state.ts';
export type RotationReason = 'message_limit' | 'token_limit' | 'scheduled_interval' | 'scheduled_daily' | 'manual_command' | 'manual_ui';
export interface RotationEvaluationInput {
    settings: RotationSettings;
    timeZone: string;
    scope: ChatScope;
    now: number;
    hasActivity: boolean;
    sessionStartedAt: number;
    lastRotatedAt: number;
    messageCount: number;
    tokenCount: number;
}
export interface RotationEvaluationResult {
    due: boolean;
    reason?: 'message_limit' | 'token_limit' | 'scheduled_interval' | 'scheduled_daily';
}
export interface RotationResult {
    rotated: boolean;
    skippedReason?: 'busy' | 'empty' | 'disposed';
    conversationKey: string;
    scope: ChatScope;
    peerId: string;
    previousSessionId?: string;
    newSessionId?: string;
    reason: RotationReason;
    memoriesAdded: number;
    handover?: ConversationHandoverRecord;
}
export interface SessionRotatorOptions {
    runtime: CompanionRuntime;
    manager: SessionManager;
    distiller?: MemoryDistiller;
    logger: Logger;
    sweepIntervalMs?: number;
    sendNotice?: (scope: ChatScope, peerId: string, text: string) => Promise<void>;
}
/**
 * Compute the rolling daily schedule slot (`YYYY-MM-DD`) in `timeZone`.
 * Before `dailyHour`, the active slot belongs to the previous calendar day.
 */
export declare function dailySlotId(ts: number, dailyHour: number, timeZone: string): string;
export declare function evaluateRotationDue(input: RotationEvaluationInput): RotationEvaluationResult;
export declare class SessionRotator {
    private readonly options;
    private readonly inflight;
    private timer;
    private disposed;
    constructor(options: SessionRotatorOptions);
    start(): void;
    dispose(): Promise<void>;
    private getMetrics;
    sweepDueConversations(): Promise<RotationResult[]>;
    maybeRotateBeforeTurn(scope: ChatScope, peerId: string): Promise<RotationResult | undefined>;
    rotateConversation(scope: ChatScope, peerId: string, reason: RotationReason, options?: {
        force?: boolean;
    }): Promise<RotationResult>;
    private doRotate;
    rotateAllActive(reason?: RotationReason): Promise<{
        rotatedCount: number;
        results: RotationResult[];
    }>;
}
//# sourceMappingURL=session-rotator.d.ts.map
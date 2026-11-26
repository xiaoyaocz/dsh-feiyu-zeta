import type { Context } from '@deepseek-ai/cordis';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { DshAgent } from '../core/session-types.ts';
import type { Logger } from '../types.ts';
export declare class LifeCoordinator {
    private readonly options;
    private handle?;
    private wakeTimer?;
    private running;
    private disposed;
    private activeRun?;
    constructor(options: {
        ctx: Context;
        runtime: CompanionRuntime;
        logger: Logger;
        composeSetup: (presetId?: string) => Promise<{
            agentPreset?: string;
            setup?: (agentCtx: Context, agent: DshAgent) => Promise<void> | void;
        }>;
        resolveModel?: (explicit?: {
            provider?: string;
            model?: string;
            reasoningEffort?: string;
        }) => Promise<{
            provider: string;
            model: string;
            reasoningEffort?: string;
        } | undefined>;
        getCwd?: () => string | undefined;
    });
    registerTools(): void;
    start(): void;
    status(): {
        enabled: boolean;
        running: boolean;
        status: "disabled" | "error" | "idle" | "running";
        sessionId: string | undefined;
        focus: string;
        summary: string;
        error: string | undefined;
        lastRunAt: number;
        lastFinishedAt: number;
        nextWakeAt: number | undefined;
        nextWakeReason: string;
        contactCount: number;
        contactDay: string;
    };
    wakeNow(reason?: string, opts?: {
        wait?: boolean;
    }): Promise<{
        started: boolean;
        reason?: string;
        sessionId?: string;
    }>;
    cancel(): void;
    private alignAgentModel;
    private ensureLifeAgent;
    private armLocalTimer;
    private scheduleNextWake;
    resetRuntimeState(): Promise<{
        previousSessionId?: string;
    }>;
    dispose(): Promise<void>;
}
//# sourceMappingURL=life.d.ts.map
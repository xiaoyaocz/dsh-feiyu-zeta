import type { Context } from '@deepseek-ai/cordis';
import type { UserMessage } from '@deepseek-ai/dsh-llm';
import type { ChatScope, ReplyTarget } from '../types.ts';
export interface SessionEventLike {
    seq?: number;
    type: string;
    time?: number;
    data?: {
        message?: {
            content?: Array<{
                type: string;
                text?: string;
            }>;
        };
        usage?: {
            input?: number;
            output?: number;
            cacheRead?: number;
            cacheWrite?: number;
        };
        [key: string]: unknown;
    };
    message?: {
        content?: Array<{
            type: string;
            text?: string;
        }>;
    };
    usage?: {
        input?: number;
        output?: number;
        cacheRead?: number;
        cacheWrite?: number;
    };
}
export interface DshAgent {
    id: string;
    status: string;
    ctx?: Context & {
        tools: {
            guard(fn: (exec: {
                agent: unknown;
                name: string;
                arguments?: unknown;
                signal?: AbortSignal;
            }) => string | undefined): () => void;
            presentAs(mode: 'native' | 'ptc'): () => void;
            schemas(agent?: unknown): Array<{
                name: string;
            }>;
        };
    };
    options?: {
        provider?: string;
        model?: string;
        reasoningEffort?: string;
    };
    session: {
        id: string;
        events?: SessionEventLike[];
        snapshotEvents?: () => readonly SessionEventLike[];
        append?: (type: string, data: unknown) => unknown;
        header?: {
            agentPreset?: string;
        };
        requestHeader?: () => {
            config?: {
                provider?: string;
                model?: string;
                reasoningEffort?: string;
            };
        } | undefined;
    };
    followup(message: UserMessage): void;
    cancel(reason: {
        kind: string;
    }): void;
    whenIdle(): Promise<void>;
    runMaintenance?: (fn: (signal: AbortSignal) => Promise<void>) => Promise<void>;
}
export interface DshAgentHandle {
    agent: DshAgent;
    dispose(): Promise<void>;
}
export interface DshAgentRegistry {
    get(id: string): DshAgent | undefined;
    create(options: Record<string, unknown>): Promise<DshAgentHandle>;
    resume(options: Record<string, unknown>): Promise<DshAgentHandle>;
    isOwnedBy?(id: string, parent: unknown): boolean;
}
export interface PresetEntry {
    id: string;
    name?: string;
    description?: string;
}
export interface PresetComposition {
    agentPreset?: string;
    setup?: (agentCtx: Context, agent: DshAgent) => Promise<void> | void;
}
export type PresetSwitchOutcome = {
    ok: true;
    presetId?: string;
} | {
    ok: false;
    reason: 'unavailable' | 'unknown-preset' | 'broken';
    message?: string;
};
export interface AgentPresetsLike {
    defaultId?: string;
    list(): Promise<Array<{
        id: string;
        name?: string;
        description?: string;
        broken?: string;
    }>>;
    resolve(id?: string): Promise<{
        id: string;
        broken?: string;
    }>;
    mount(ctx: Context, id?: string): Promise<{
        id: string;
    }>;
    composedPreset?(ctx: Context): string | undefined;
    serviceFor?<T = unknown>(agent: DshAgent, name: string): T | undefined;
}
export interface CompactionServiceLike {
    compactNow(agentCtx: {
        session: DshAgent['session'];
        options: {
            provider?: string;
            model?: string;
        };
        runMaintenance?: (fn: (signal: AbortSignal) => Promise<void>) => Promise<void>;
    }, signal: AbortSignal): Promise<{
        shadowedSeqs: number[];
        shadowedTokenCount: number;
    } | null>;
}
export type CompactOutcome = {
    ok: true;
    shadowed: number;
    tokens: number;
} | {
    ok: false;
    reason: 'no-session' | 'busy' | 'unavailable' | 'failed';
    message?: string;
};
export interface SessionRecord {
    sessionKey: string;
    sessionId: string;
    agent: DshAgent;
    handle: DshAgentHandle;
    replyTarget: ReplyTarget;
    scope: ChatScope;
    peerId: string;
    senderId: string;
    createdAt?: number;
    lastActivity: number;
    agentPreset?: string;
    selectedModel?: {
        provider: string;
        model: string;
        reasoningEffort?: string;
    };
    requestSignal?: AbortSignal;
    abortRequest?: () => void;
    requestHandle?: string;
}
export interface SessionStatus {
    active: boolean;
    sessionId?: string;
    provider?: string;
    model?: string;
    reasoningEffort?: string;
    preset?: string;
    defaultProvider?: string;
    defaultModel?: string;
    defaultReasoningEffort?: string;
    defaultPreset?: string;
    lastActivity?: number;
    messageCount: number;
}
export interface TokenUsageStats {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
}
//# sourceMappingURL=session-types.d.ts.map
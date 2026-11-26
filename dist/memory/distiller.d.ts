import type { Context } from '@deepseek-ai/cordis';
import type { Logger } from '../types.ts';
import type { CompanionSettings } from '../core/state.ts';
import type { ConversationHandoverRecord, EpisodeRecord, MemoryEngine } from './engine.ts';
export interface HandoverTurnInput {
    role: 'user' | 'assistant';
    speakerName?: string;
    content: string;
    occurredAt?: number;
}
export interface HandoverDraft {
    summary: string;
    ongoingTopics: string[];
    openLoops: string[];
    recentExcerpt: string;
    memoriesAdded: number;
    usedLlm: boolean;
}
export declare function formatRecentTurnsExcerpt(turns: readonly HandoverTurnInput[], keepRecentTurns: number): string;
export interface MemoryDistillerOptions {
    ctx: Context;
    engine: MemoryEngine;
    logger: Logger;
    getSettings: () => CompanionSettings;
    onMoodChanged?: (mood: string) => Promise<void> | void;
    fallbackRoute?: () => Promise<{
        provider?: string;
        model?: string;
        reasoningEffort?: string;
    } | undefined> | {
        provider?: string;
        model?: string;
        reasoningEffort?: string;
    } | undefined;
    sanitizeReasoningEffort?: (provider: string, model: string, effort?: string) => Promise<string | undefined>;
}
export declare class MemoryDistiller {
    private readonly options;
    private readonly timers;
    private readonly counts;
    private readonly inflight;
    private chain;
    private disposed;
    constructor(options: MemoryDistillerOptions);
    schedule(conversationKey: string): void;
    flushConversation(conversationKey: string, options?: {
        force?: boolean;
    }): Promise<number>;
    distillAllPending(): Promise<{
        processed: number;
        memoriesAdded: number;
    }>;
    private enqueue;
    private resolveRoute;
    private runOne;
    createHandover(input: {
        conversationKey: string;
        conversationLabel: string;
        scope: 'c2c' | 'group' | 'life';
        peerId: string;
        turns: readonly HandoverTurnInput[];
        previousHandover?: ConversationHandoverRecord;
        keepRecentTurns: number;
        recentEpisodes?: EpisodeRecord[];
    }): Promise<HandoverDraft>;
    cancelPending(): Promise<void>;
    dispose(): Promise<void>;
}
//# sourceMappingURL=distiller.d.ts.map
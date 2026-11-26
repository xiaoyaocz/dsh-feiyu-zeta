import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionSettings } from '../core/state.ts';
import type { MemoryEngine } from '../memory/engine.ts';
import type { ConversationBinding } from '../types.ts';
export interface PromptContextInput {
    settings: CompanionSettings;
    qqConfig?: ImQQBotConfig;
    binding?: ConversationBinding;
    isLife: boolean;
    isSubagent: boolean;
    artifactsDir: string;
    personaPhoto?: {
        filePath: string;
        description: string;
    };
    memoryEngine: MemoryEngine;
    turnMeta?: {
        conversationLabel: string;
        speakerPersonIds: string[];
        queryText: string;
        isAdmin: boolean;
        recentAttachmentPaths: string[];
        adminCwd?: string;
        sessionMessageCount?: number;
    };
    lifeContext?: {
        focus: string;
        summary: string;
        nextWakeAt?: number;
        nextWakeReason: string;
        readableSummary?: string;
        contactableSummary?: string;
    };
}
export declare function buildSystemPromptText(input: PromptContextInput): string;
export declare function buildDynamicContextText(input: PromptContextInput): string;
/**
 * Install complete systemPrompt takeover + runtime-context suppression on an Agent's scoped context.
 */
export declare function attachCompanionPrompt(agentCtx: Context, resolveInput: () => PromptContextInput | undefined): () => void;
//# sourceMappingURL=prompt-builder.d.ts.map
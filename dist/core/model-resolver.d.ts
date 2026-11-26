import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { Logger } from '../types.ts';
export interface ReasoningEffortOption {
    id: string;
    name: string;
    description?: string;
}
export interface ModelReasoningCapability {
    efforts: readonly ReasoningEffortOption[];
    defaultEffort?: string;
}
export interface ModelRoute {
    provider: string;
    model: string;
    reasoningEffort?: string;
}
export interface ModelEntry {
    provider: string;
    id: string;
    name: string;
    inputModalities?: readonly string[];
    reasoning?: ModelReasoningCapability;
    reasoningKnown?: boolean;
}
interface PrefsData {
    overrides: Record<string, ModelRoute>;
    sessionIds: Record<string, string>;
    presets: Record<string, string>;
}
export declare class PrefsStore {
    private readonly filePath;
    private readonly logger?;
    private data;
    constructor(filePath: string, logger?: Logger | undefined);
    private load;
    private save;
    getOverride(key: string): ModelRoute | undefined;
    setOverride(key: string, route: ModelRoute): void;
    clearOverride(key: string): void;
    getSessionId(key: string): string | undefined;
    setSessionId(key: string, sessionId: string): void;
    clearAllSessionIds(): string[];
    getPreset(key: string): string | undefined;
    setPreset(key: string, presetId: string): void;
    clearPreset(key: string): void;
    snapshot(): PrefsData;
}
export declare function sharedPreferencesKey(appId: string): string;
export declare class ModelResolver {
    private readonly ctx;
    private readonly config;
    private readonly logger;
    private readonly prefs;
    constructor(ctx: Context, config: ImQQBotConfig, logger: Logger, dataDir: string);
    private get sharedKey();
    private get configuredEffort();
    private readHostDefaultService;
    private getHostDefault;
    private applyConfigEffort;
    getEffectiveRoute(_sessionKey?: string): ModelRoute | undefined;
    getResumeRoute(_sessionKey?: string): ModelRoute | undefined;
    resolveModelReasoning(provider: string, model: string, signal?: AbortSignal): Promise<{
        known: boolean;
        reasoning?: ModelReasoningCapability;
    }>;
    sanitizeReasoningEffort(provider: string, model: string, effort?: string, signal?: AbortSignal): Promise<string | undefined>;
    resolveDefaultRoute(): Promise<ModelRoute | undefined>;
    resolveEffectiveRoute(sessionKey?: string, explicit?: {
        provider?: string;
        model?: string;
        reasoningEffort?: string;
    }): Promise<ModelRoute | undefined>;
    resolveVisionRoute(explicit?: {
        provider?: string;
        model?: string;
    }): Promise<ModelRoute | undefined>;
    setOverride(_sessionKey: string, route: ModelRoute): void;
    clearOverride(_sessionKey: string): void;
    getSessionId(sessionKey: string): string | undefined;
    setSessionId(sessionKey: string, sessionId: string): void;
    clearAllSessionIds(): string[];
    getPreset(_sessionKey?: string): string | undefined;
    setPreset(_sessionKey: string, presetId: string): void;
    clearPreset(_sessionKey: string): void;
    listProviders(): string[];
    listModels(): Promise<ModelEntry[]>;
    supportsImages(provider?: string, model?: string, signal?: AbortSignal): Promise<boolean>;
}
export {};
//# sourceMappingURL=model-resolver.d.ts.map
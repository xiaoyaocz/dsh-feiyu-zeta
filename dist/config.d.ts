import Schema from '@deepseek-ai/schemastery';
export interface AccessControlConfig {
    c2cMode: 'open' | 'allowlist' | 'disabled';
    c2cAllow: string[];
    groupMode: 'open' | 'allowlist' | 'disabled';
    groupAllow: string[];
}
export interface MediaConfig {
    enabled: boolean;
    maxMB: number;
    ttlHours: number;
}
export interface VisionConfig {
    enabled: boolean;
    provider: string;
    model: string;
    defaultPrompt: string;
    maxBytes: number;
    maxTokens: number;
    timeoutMs: number;
}
export interface SendFileConfig {
    restrictPaths: boolean;
    extraRoots: string[];
    sendPresentedFiles: boolean;
    maxFiles: number;
}
export interface ImQQBotConfig {
    zeta?: {
        dataDir?: string;
        connectQQ?: boolean;
    };
    appId: string;
    appSecret: string;
    provider?: string;
    model?: string;
    reasoningEffort?: string;
    preset?: string;
    cwd?: string;
    requireMention: boolean;
    multiBubble: boolean;
    streaming: boolean;
    groupPrompt?: string;
    directPrompt?: string;
    textChunkLimit: number;
    sessionIdleTimeout: number;
    maxQueue: number;
    processingTimeoutMs: number;
    askTimeoutMs: number;
    historyLimit: number;
    access: AccessControlConfig;
    showToolResults: boolean;
    debug: boolean;
    media: MediaConfig;
    vision: VisionConfig;
    sendFile: SendFileConfig;
}
export declare const AccessControlSchema: Schema<AccessControlConfig>;
export declare const ConfigSchema: Schema<ImQQBotConfig>;
//# sourceMappingURL=config.d.ts.map
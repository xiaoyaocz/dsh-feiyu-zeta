export type ChatScope = 'c2c' | 'group';
export interface ReplyTarget {
    scope: ChatScope;
    targetId: string;
    msgId?: string;
    eventId?: string;
}
export interface Logger {
    info(message: string, ...args: unknown[]): void;
    warn(message: string, ...args: unknown[]): void;
    error(message: string, ...args: unknown[]): void;
    debug(message: string, ...args: unknown[]): void;
}
export interface RawAttachment {
    content_type: string;
    filename: string;
    size: number;
    url: string;
    width?: number;
    height?: number;
    asr_refer_text?: string;
    voice_wav_url?: string;
}
export interface QuotedAttachment {
    contentType: string;
    filename?: string;
    url?: string;
    asrText?: string;
    voiceWavUrl?: string;
}
export interface ConversationBinding {
    key: string;
    appId: string;
    scope: ChatScope;
    peerId: string;
    sessionId: string;
    title?: string;
}
export interface ConversationRecord {
    key: string;
    appId: string;
    scope: ChatScope;
    peerId: string;
    target: string;
    title?: string;
    alias?: string;
    sessionId?: string;
    lastSeenAt: number;
    active: boolean;
    activeObservedAt?: number;
}
export interface ModuleExecution {
    agent: unknown;
    signal: AbortSignal;
    callId?: string;
}
export interface SpeechProviderConfig {
    model: string;
    voice: string;
    speed: number;
    emotion?: string;
}
export interface SpeechSettings {
    enabled: boolean;
    provider: 'mimo' | 'minimax';
    asrEnabled: boolean;
    mimo: SpeechProviderConfig;
    minimax: SpeechProviderConfig;
    maxTextCharacters: number;
    timeoutMs: number;
}
export interface ModuleHost {
    readonly ctx: import('@deepseek-ai/cordis').Context;
    readonly dataDir: string;
    bindingFor(agent: unknown): ConversationBinding | undefined;
    isLifeAgent(agent: unknown): boolean;
    isHostAgent?(agent: unknown): boolean;
    isIdentityActor?(agent: unknown): boolean;
    spaceFor?(agent: unknown): string;
    directoryFor(agent: unknown, kind: 'speech' | 'memes'): Promise<string>;
    resolveApiKey(provider: 'mimo' | 'minimax'): Promise<string>;
    resolveServiceKey?(provider: 'cloudflare' | 'apimart'): Promise<string>;
    validateSendTarget?(agent: unknown, target: string | undefined, kind: 'text' | 'speech' | 'memes' | 'file'): void;
    sendFile(agent: unknown, absolutePath: string, target: string | undefined, signal: AbortSignal): Promise<Record<string, unknown>>;
    sendText?(agent: unknown, text: string, target: string | undefined, signal: AbortSignal, opts?: {
        mentionOpenId?: string;
    }): Promise<Record<string, unknown>>;
    requestKeyFor?(agent: unknown): string | undefined;
    requireWritable?(): void;
}
//# sourceMappingURL=types.d.ts.map
import type { Logger } from '../types.ts';
export interface InboundVoiceResult {
    text?: string;
    source: 'qq_asr' | 'mimo_asr' | 'none';
    localPath?: string;
    error?: string;
}
export declare function transcribeInboundVoice(options: {
    filename: string;
    contentType: string;
    url?: string;
    voiceWavUrl?: string;
    asrReferText?: string;
    mediaDir: string;
    asrEnabled: boolean;
    mimoApiKey?: string;
    model?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
    logger?: Logger;
    fetchImpl?: typeof fetch;
}): Promise<InboundVoiceResult>;
//# sourceMappingURL=voice-asr.d.ts.map
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SpeechSettings } from '../types.ts';
export interface VoiceOption {
    id: string;
    name: string;
    provider: 'mimo' | 'minimax';
    group: string;
    note?: string;
}
export declare const MIMO_TTS_MODELS: readonly ["mimo-v2.5-tts", "mimo-v2-tts"];
export declare const MINIMAX_TTS_MODELS: readonly ["speech-2.8-hd", "speech-2.8-turbo", "speech-2.6-hd", "speech-2.6-turbo", "speech-02-hd", "speech-02-turbo"];
export declare const BUILTIN_VOICE_OPTIONS: VoiceOption[];
export interface SynthesizeResult {
    filePath: string;
    provider: 'mimo' | 'minimax';
    voice: string;
    mime: string;
    byteLength: number;
}
export declare function synthesizeMimoTts(options: {
    apiKey: string;
    model: string;
    voice: string;
    text: string;
    speed: number;
    emotion?: string;
    timeoutMs: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
}): Promise<{
    bytes: Uint8Array;
    ext: string;
    mime: string;
}>;
export declare function normalizeMinimaxEmotion(raw?: string): string | undefined;
export declare function synthesizeMinimaxTts(options: {
    apiKey: string;
    model: string;
    voice: string;
    text: string;
    speed: number;
    emotion?: string;
    timeoutMs: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
}): Promise<{
    bytes: Uint8Array;
    ext: string;
    mime: string;
}>;
export declare function synthesizeSpeechToFile(options: {
    speech: SpeechSettings;
    apiKey: string;
    text: string;
    outputDir: string;
    provider?: 'mimo' | 'minimax';
    model?: string;
    voice?: string;
    emotion?: string;
    speed?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
}): Promise<SynthesizeResult>;
export declare function registerSpeechTools(runtime: CompanionRuntime): void;
//# sourceMappingURL=speech.d.ts.map
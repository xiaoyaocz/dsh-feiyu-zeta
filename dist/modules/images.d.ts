import type { CompanionRuntime } from '../core/runtime.ts';
import { type ImageBackground, type ImageComplexity, type ImageGptVersion, type ImageModeration, type ImageOutputFormat, type ImageQuality, type ImageResolution, type ImageSvgReasoningEffort } from '../shared/image-models.ts';
import type { PersonaPhotoStore } from './persona-photo.ts';
export interface GeneratedImageItem {
    fileName: string;
    filePath: string;
    prompt: string;
    selfPortrait: boolean;
    createdAt: number;
    size: number;
    model?: string;
}
export interface GeneratedImageResult extends GeneratedImageItem {
    items: GeneratedImageItem[];
    taskId?: string;
}
export declare class ImageManager {
    readonly outputDir: string;
    private readonly recordsPath;
    private records;
    constructor(dataDir: string);
    init(): Promise<void>;
    list(): Promise<GeneratedImageItem[]>;
    generate(options: {
        apiKey: string;
        baseUrl: string;
        model: string;
        prompt: string;
        size?: string;
        resolution?: ImageResolution;
        n?: number;
        nsfwCheck?: boolean;
        officialFallback?: boolean;
        googleSearch?: boolean;
        googleImageSearch?: boolean;
        version?: ImageGptVersion;
        quality?: ImageQuality;
        outputFormat?: ImageOutputFormat;
        outputCompression?: number;
        background?: ImageBackground;
        moderation?: ImageModeration;
        complexity?: ImageComplexity;
        frameCount?: number;
        frameDurationMs?: number;
        svgModel?: string;
        svgReasoningEffort?: ImageSvgReasoningEffort;
        imageUrls?: readonly string[];
        selfPortrait?: boolean;
        personaPhoto?: {
            filePath: string;
            mediaType: string;
            description: string;
        };
        timeoutMs?: number;
        pollIntervalMs?: number;
        maxWaitMs?: number;
        maxImageBytes?: number;
        signal?: AbortSignal;
        fetchImpl?: typeof fetch;
    }): Promise<GeneratedImageResult>;
}
export declare function registerImageTools(runtime: CompanionRuntime, manager: ImageManager, personaPhoto: PersonaPhotoStore): void;
//# sourceMappingURL=images.d.ts.map
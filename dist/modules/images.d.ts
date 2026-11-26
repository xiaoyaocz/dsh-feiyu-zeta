import type { CompanionRuntime } from '../core/runtime.ts';
import type { PersonaPhotoStore } from './persona-photo.ts';
export interface GeneratedImageItem {
    fileName: string;
    filePath: string;
    prompt: string;
    selfPortrait: boolean;
    createdAt: number;
    size: number;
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
        selfPortrait?: boolean;
        personaPhoto?: {
            filePath: string;
            mediaType: string;
            description: string;
        };
        timeoutMs?: number;
        signal?: AbortSignal;
        fetchImpl?: typeof fetch;
    }): Promise<GeneratedImageItem>;
}
export declare function registerImageTools(runtime: CompanionRuntime, manager: ImageManager, personaPhoto: PersonaPhotoStore): void;
//# sourceMappingURL=images.d.ts.map
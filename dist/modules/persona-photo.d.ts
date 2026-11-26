import type { CompanionRuntime } from '../core/runtime.ts';
export interface PersonaPhotoMeta {
    fileName: string;
    mediaType: string;
    description: string;
    updatedAt: number;
    sha256: string;
}
export declare class PersonaPhotoStore {
    private readonly dir;
    private readonly metaPath;
    private meta?;
    private constructor();
    static open(dataDir: string): Promise<PersonaPhotoStore>;
    get(): {
        filePath: string;
        description: string;
        mediaType: string;
        updatedAt: number;
    } | undefined;
    setPhoto(bytes: Uint8Array, originalName?: string, description?: string): Promise<PersonaPhotoMeta>;
    updateDescription(description: string): Promise<PersonaPhotoMeta | undefined>;
    remove(): Promise<void>;
}
export declare function registerPersonaPhotoTool(runtime: CompanionRuntime, store: PersonaPhotoStore): void;
//# sourceMappingURL=persona-photo.d.ts.map
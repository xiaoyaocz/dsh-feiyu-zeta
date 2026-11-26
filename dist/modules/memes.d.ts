import type { CompanionRuntime } from '../core/runtime.ts';
export interface MemeItem {
    id: string;
    source: 'builtin' | 'shared';
    tag: string;
    fileName: string;
    filePath: string;
    caption: string;
    keywords: string;
}
export declare class MemeManager {
    readonly builtInRoot: string;
    readonly sharedRoot: string;
    private builtInStore?;
    private sharedStore?;
    constructor(dataDir: string);
    init(): Promise<void>;
    refresh(): void;
    private toItems;
    list(tag?: string, query?: string): {
        memes: MemeItem[];
        tags: string[];
    };
    search(query: string, limit?: number, tag?: string): MemeItem[];
    getById(id: string): MemeItem | undefined;
    addBytes(bytes: Uint8Array, options: {
        fileName?: string;
        tag?: string;
        caption?: string;
        keywords?: string;
    }): Promise<MemeItem>;
    learnFromPath(localPath: string, options: {
        tag?: string;
        caption?: string;
        keywords?: string;
    }): Promise<MemeItem>;
    updateShared(id: string, patch: {
        tag?: string;
        caption?: string;
        keywords?: string;
    }): Promise<MemeItem | undefined>;
    removeShared(id: string): Promise<boolean>;
    importZip(zipBytes: Uint8Array, defaultTag?: string): Promise<{
        imported: number;
        skipped: number;
    }>;
    exportSharedZip(): Promise<Buffer>;
    close(): void;
}
export declare function registerMemeTools(runtime: CompanionRuntime, manager: MemeManager): void;
//# sourceMappingURL=memes.d.ts.map
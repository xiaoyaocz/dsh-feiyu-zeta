export interface RestorableConfigFiles {
    targetPath?: string;
    entries: Array<{
        archivePath: string;
        hostPath: string;
        content: string;
    }>;
}
export declare function resolveScheduleStorageFile(): string;
export declare function exportHostScheduleFile(tmpDest: string): Promise<boolean>;
export declare function stageStagedScheduleRestore(bytes: Uint8Array, dataDir: string): Promise<string>;
export declare function applyStagedScheduleRestoreIfAny(dataDir?: string): Promise<boolean>;
export declare function resolveHostConfigPaths(): string[];
//# sourceMappingURL=backup-config.d.ts.map
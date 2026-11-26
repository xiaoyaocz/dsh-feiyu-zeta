export declare function resolveSessionsRoot(): string;
export declare function collectSessionFiles(sessionIds: ReadonlySet<string>): Promise<Array<{
    archivePath: string;
    data: Uint8Array;
}>>;
export declare function restoreSessionFiles(entries: ReadonlyArray<{
    archivePath: string;
    data: Uint8Array;
}>): Promise<number>;
export declare function removeSessionFiles(sessionIds: ReadonlySet<string>): Promise<number>;
//# sourceMappingURL=backup-sessions.d.ts.map
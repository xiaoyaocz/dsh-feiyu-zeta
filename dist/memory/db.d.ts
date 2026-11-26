import { DatabaseSync } from 'node:sqlite';
export declare class CompanionMemoryDb {
    readonly filePath: string;
    readonly db: DatabaseSync;
    private closed;
    constructor(filePath: string);
    transaction<T>(fn: () => T): T;
    exportSnapshot(destPath: string): void;
    close(): void;
}
//# sourceMappingURL=db.d.ts.map
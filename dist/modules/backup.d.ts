import type { CompanionRuntime } from '../core/runtime.ts';
import { type BackupInspectResult } from './backup-archive.ts';
export declare class BackupCoordinator {
    private readonly runtime;
    constructor(runtime: CompanionRuntime);
    exportBackup(passphrase: string): Promise<{
        bytes: Uint8Array;
        fileName: string;
        entryCount: number;
    }>;
    inspectBackup(bytes: Uint8Array, passphrase: string): Promise<BackupInspectResult>;
    restoreBackup(bytes: Uint8Array, passphrase: string): Promise<{
        restoredEntries: number;
        requiresRestart: true;
    }>;
}
//# sourceMappingURL=backup.d.ts.map
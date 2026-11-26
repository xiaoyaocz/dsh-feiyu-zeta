export declare const BACKUP_FORMAT = "feiyu-companion-v2";
export interface BackupEntry {
    name: string;
    data: Uint8Array;
}
export interface BackupInspectResult {
    format: string;
    valid: boolean;
    entryCount: number;
    entries: string[];
    manifest?: Record<string, unknown>;
}
export declare function sealEncryptedBackup(entries: BackupEntry[], passphrase: string): Promise<Uint8Array>;
export declare function openEncryptedBackup(payload: Uint8Array, passphrase: string): Promise<Map<string, Buffer>>;
export declare function inspectEncryptedBackup(payload: Uint8Array, passphrase: string): Promise<BackupInspectResult>;
//# sourceMappingURL=backup-archive.d.ts.map
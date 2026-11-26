import { createCipheriv, createDecipheriv, randomBytes, scrypt as scryptCb } from 'node:crypto';
import { unzipBounded, zipStore } from '../../vendor/dsh-meme/zip.js';

export const BACKUP_FORMAT = 'feiyu-companion-v2';
const MAGIC = Buffer.from('FEIYU2\0\x01', 'binary'); // 8 bytes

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

function deriveKey(passphrase: string, salt: Uint8Array): Promise<Buffer> {
  const pass = passphrase.trim();
  if (pass.length < 4) return Promise.reject(new Error('备份密码至少需要 4 个字符'));
  return new Promise<Buffer>((resolveKey, rejectKey) => {
    scryptCb(pass, salt, 32, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) rejectKey(err);
      else resolveKey(key);
    });
  });
}

export async function sealEncryptedBackup(
  entries: BackupEntry[],
  passphrase: string,
): Promise<Uint8Array> {
  const zipBytes = zipStore(entries);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(passphrase, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(MAGIC);
  const ciphertext = Buffer.concat([cipher.update(zipBytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, salt, iv, tag, ciphertext]);
}

export async function openEncryptedBackup(
  payload: Uint8Array,
  passphrase: string,
): Promise<Map<string, Buffer>> {
  const buf = Buffer.from(payload);
  if (buf.byteLength < MAGIC.byteLength + 16 + 12 + 16 + 4) {
    throw new Error('备份文件损坏或长度无效');
  }
  if (!buf.subarray(0, MAGIC.byteLength).equals(MAGIC)) {
    throw new Error('不支持的备份格式（仅支持 v2 加密档案）');
  }

  let offset = MAGIC.byteLength;
  const salt = buf.subarray(offset, offset + 16);
  offset += 16;
  const iv = buf.subarray(offset, offset + 12);
  offset += 12;
  const tag = buf.subarray(offset, offset + 16);
  offset += 16;
  const ciphertext = buf.subarray(offset);

  const key = await deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);

  let zipBytes: Buffer;
  try {
    zipBytes = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('备份密码错误或档案已被篡改');
  }

  return unzipBounded(zipBytes, {
    maxEntries: 2000,
    maxEntryBytes: 64 * 1024 * 1024,
    maxTotalBytes: 256 * 1024 * 1024,
    maxArchiveBytes: 256 * 1024 * 1024,
  });
}

export async function inspectEncryptedBackup(
  payload: Uint8Array,
  passphrase: string,
): Promise<BackupInspectResult> {
  const map = await openEncryptedBackup(payload, passphrase);
  let manifest: Record<string, unknown> | undefined;
  const manifestBuf = map.get('manifest.json');
  if (manifestBuf) {
    try {
      manifest = JSON.parse(manifestBuf.toString('utf8')) as Record<string, unknown>;
    } catch {
      manifest = undefined;
    }
  }
  const format = typeof manifest?.format === 'string' ? manifest.format : BACKUP_FORMAT;
  if (format !== BACKUP_FORMAT) {
    throw new Error(`不匹配的备份版本: ${format}`);
  }
  return {
    format,
    valid: true,
    entryCount: map.size,
    entries: [...map.keys()],
    manifest,
  };
}

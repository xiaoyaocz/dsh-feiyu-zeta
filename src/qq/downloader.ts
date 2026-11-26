import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { Logger, QuotedAttachment, RawAttachment } from '../types.ts';

export type ImageMediaType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/bmp';
export type SaveableImageMediaType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
export type AttachmentCategory = 'image' | 'voice' | 'video' | 'file';

export interface DownloadedAttachment {
  index: number;
  filename: string;
  contentType: string;
  sniffedType?: string;
  category: AttachmentCategory;
  localPath: string;
  bytes: Uint8Array;
  size: number;
  url: string;
  asrText?: string;
  voiceWavUrl?: string;
  width?: number;
  height?: number;
}

export interface DownloadFailure {
  index: number;
  filename: string;
  url: string;
  error: string;
}

export interface DownloadAttachmentsResult {
  items: DownloadedAttachment[];
  failures: DownloadFailure[];
}

export interface FetchBinaryOptions {
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

const DEFAULT_MAX_BYTES = 30 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;

const QQ_CDN_SUFFIXES = [
  '.qq.com',
  '.qq.com.cn',
  '.qpic.cn',
  '.qlogo.cn',
  '.gtimg.cn',
  '.myqcloud.com',
];

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'audio/wav': '.wav',
  'audio/mpeg': '.mp3',
  'audio/ogg': '.ogg',
  'audio/silk': '.silk',
  'audio/flac': '.flac',
  'video/mp4': '.mp4',
  'application/pdf': '.pdf',
};

const EXT_TO_IMAGE_MIME: Record<string, ImageMediaType> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

export function isQqCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(normalizeDownloadUrl(rawUrl));
    const host = parsed.hostname.toLowerCase();
    return QQ_CDN_SUFFIXES.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function normalizeDownloadUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replaceAll('&amp;', '&');
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function ipv4ToInt(ip: string): number | undefined {
  const parts = ip.split('.');
  if (parts.length !== 4) return undefined;
  let value = 0;
  for (const part of parts) {
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return undefined;
    value = (value << 8) | num;
  }
  return value >>> 0;
}

function isFakeIpV4(num: number): boolean {
  // 198.18.0.0/15 (RFC 2544 / common Clash & Sing-box Fake-IP TUN range)
  return (num & 0xfffe_0000) >>> 0 === 0xc612_0000;
}

export function isBlockedIp(rawIp: string, options: { allowFakeIp?: boolean } = {}): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) {
    return isBlockedIp(ip.slice('::ffff:'.length), options);
  }
  const kind = isIP(ip);
  if (kind === 4) {
    const num = ipv4ToInt(ip);
    if (num === undefined) return true;
    if (options.allowFakeIp && isFakeIpV4(num)) return false;
    // 0.0.0.0/8, 10.0.0.0/8, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, 224.0.0.0+
    const a = (num >>> 24) & 0xff;
    const b = (num >>> 16) & 0xff;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (!options.allowFakeIp && isFakeIpV4(num)) return true;
    return false;
  }
  if (kind === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafeFetchUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeDownloadUrl(rawUrl);
  const parsed = new URL(normalized);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`不支持的协议: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost')) {
    throw new Error(`禁止访问本地主机: ${host}`);
  }
  const qqCdn = isQqCdnUrl(normalized);
  if (isIP(host)) {
    if (isBlockedIp(host, { allowFakeIp: false })) {
      throw new Error(`禁止访问内网地址: ${host}`);
    }
    return parsed;
  }
  try {
    const resolved = await lookup(host, { all: true, verbatim: true });
    for (const entry of resolved) {
      if (isBlockedIp(entry.address, { allowFakeIp: qqCdn })) {
        throw new Error(`目标域名解析到受限地址 (${host} -> ${entry.address})`);
      }
    }
  } catch (error) {
    // Allow DNS resolution through system HTTP proxies when local DNS is unavailable, unless explicitly blocked above.
    if (error instanceof Error && error.message.includes('受限地址')) throw error;
  }
  return parsed;
}

export function sniffImageMediaType(bytes: Uint8Array): ImageMediaType | undefined {
  if (bytes.length < 4) return undefined;
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return 'image/png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
    && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) {
    return 'image/gif';
  }
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return 'image/webp';
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }
  return undefined;
}

export function sniffAudioMediaType(bytes: Uint8Array): string | undefined {
  if (bytes.length < 4) return undefined;
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) {
    return 'audio/wav';
  }
  if ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)
    || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) {
    return 'audio/mpeg';
  }
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return 'audio/ogg';
  }
  if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) {
    return 'audio/flac';
  }
  const head = Buffer.from(bytes.subarray(0, 12)).toString('ascii');
  if (head.includes('#!SILK_V3')) return 'audio/silk';
  return undefined;
}

export function sniffVideoMediaType(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return 'video/mp4';
  }
  return undefined;
}

export function asSaveableImageType(mediaType: string | undefined): SaveableImageMediaType | undefined {
  if (mediaType === 'image/png' || mediaType === 'image/jpeg' || mediaType === 'image/gif' || mediaType === 'image/webp') {
    return mediaType;
  }
  return undefined;
}

export function inferCategory(contentType: string, filename: string, sniffedType?: string): AttachmentCategory {
  const mime = (sniffedType || contentType || '').toLowerCase();
  const ext = extname(filename).toLowerCase();
  if (mime.startsWith('image/') || EXT_TO_IMAGE_MIME[ext]) return 'image';
  if (mime.startsWith('audio/') || mime.includes('voice') || ['.silk', '.slk', '.amr', '.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac'].includes(ext)) {
    return 'voice';
  }
  if (mime.startsWith('video/') || ['.mp4', '.mov', '.mkv', '.webm', '.avi'].includes(ext)) {
    return 'video';
  }
  return 'file';
}

export function sanitizeAttachmentFilename(raw: string | undefined, contentType: string, index: number): string {
  const cleaned = basename(raw || '').replace(/[^\w.\-\u4e00-\u9fff]+/g, '_').replace(/^[._-]+/, '');
  if (cleaned && extname(cleaned)) return cleaned.slice(0, 120);
  const ext = MIME_TO_EXT[contentType.toLowerCase()] ?? '';
  return `${cleaned || `attachment-${index + 1}`}${ext}`;
}

export async function fetchBinaryWithSafety(
  rawUrl: string,
  options: FetchBinaryOptions = {},
): Promise<{ bytes: Uint8Array; contentType: string; finalUrl: string }> {
  const maxBytes = Math.max(1024, options.maxBytes ?? DEFAULT_MAX_BYTES);
  const timeoutMs = Math.max(1000, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  let currentUrl = await assertSafeFetchUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchImpl(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        Accept: '*/*',
      },
      signal,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error(`重定向响应缺少 Location (${response.status})`);
      if (hop === MAX_REDIRECTS) throw new Error('附件下载重定向次数过多');
      currentUrl = await assertSafeFetchUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || '下载失败'}`);
    }

    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new Error(`附件大小 (${declaredLength} 字节) 超过上限 ${maxBytes} 字节`);
    }

    const contentType = (response.headers.get('content-type') || '').split(';')[0]!.trim().toLowerCase();
    if (!response.body) {
      const buf = new Uint8Array(await response.arrayBuffer());
      if (buf.byteLength > maxBytes) {
        throw new Error(`附件实际大小 (${buf.byteLength} 字节) 超过上限 ${maxBytes} 字节`);
      }
      return { bytes: buf, contentType, finalUrl: currentUrl.toString() };
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`附件下载体积超过上限 ${maxBytes} 字节`);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { bytes, contentType, finalUrl: currentUrl.toString() };
  }

  throw new Error('附件下载失败');
}

export async function downloadAttachments(
  attachments: ReadonlyArray<RawAttachment | QuotedAttachment>,
  mediaDir: string,
  options: {
    maxBytes?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    logger?: Logger;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<DownloadAttachmentsResult> {
  const items: DownloadedAttachment[] = [];
  const failures: DownloadFailure[] = [];
  if (!attachments.length) return { items, failures };

  await mkdir(mediaDir, { recursive: true });
  const batchStamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  for (let i = 0; i < attachments.length; i += 1) {
    const raw = attachments[i]!;
    const rawUrl = 'url' in raw ? raw.url : undefined;
    const rawFilename = raw.filename || `attachment-${i + 1}`;
    const declaredType = ('content_type' in raw ? raw.content_type : raw.contentType) || '';
    const asrText = 'asr_refer_text' in raw ? raw.asr_refer_text : 'asrText' in raw ? raw.asrText : undefined;
    const voiceWavUrl = 'voice_wav_url' in raw ? raw.voice_wav_url : 'voiceWavUrl' in raw ? raw.voiceWavUrl : undefined;

    if (!rawUrl) {
      failures.push({ index: i, filename: rawFilename, url: '', error: '附件缺少下载地址' });
      continue;
    }

    try {
      const { bytes, contentType, finalUrl } = await fetchBinaryWithSafety(rawUrl, {
        maxBytes: options.maxBytes,
        timeoutMs: options.timeoutMs,
        signal: options.signal,
        fetchImpl: options.fetchImpl,
      });

      const sniffedType = sniffImageMediaType(bytes) ?? sniffAudioMediaType(bytes) ?? sniffVideoMediaType(bytes);
      const effectiveType = sniffedType || (contentType && contentType !== 'application/octet-stream' ? contentType : '') || declaredType || 'application/octet-stream';
      const safeName = sanitizeAttachmentFilename(raw.filename, effectiveType, i);
      const localPath = join(mediaDir, `${batchStamp}-${i}-${safeName}`);
      await writeFile(localPath, bytes);

      items.push({
        index: i,
        filename: raw.filename || safeName,
        contentType: effectiveType,
        sniffedType,
        category: inferCategory(effectiveType, safeName, sniffedType),
        localPath,
        bytes,
        size: bytes.byteLength,
        url: finalUrl,
        asrText: asrText?.trim() || undefined,
        voiceWavUrl: voiceWavUrl?.trim() || undefined,
        width: 'width' in raw ? raw.width : undefined,
        height: 'height' in raw ? raw.height : undefined,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      options.logger?.warn(`[qq/downloader] 附件下载失败 (${rawFilename}): ${message}`);
      failures.push({ index: i, filename: rawFilename, url: rawUrl, error: message });
    }
  }

  return { items, failures };
}

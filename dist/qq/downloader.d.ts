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
export declare function isQqCdnUrl(rawUrl: string): boolean;
export declare function normalizeDownloadUrl(rawUrl: string): string;
export declare function isBlockedIp(rawIp: string, options?: {
    allowFakeIp?: boolean;
}): boolean;
export declare function sniffImageMediaType(bytes: Uint8Array): ImageMediaType | undefined;
export declare function sniffAudioMediaType(bytes: Uint8Array): string | undefined;
export declare function sniffVideoMediaType(bytes: Uint8Array): string | undefined;
export declare function asSaveableImageType(mediaType: string | undefined): SaveableImageMediaType | undefined;
export declare function inferCategory(contentType: string, filename: string, sniffedType?: string): AttachmentCategory;
export declare function sanitizeAttachmentFilename(raw: string | undefined, contentType: string, index: number): string;
export declare function fetchBinaryWithSafety(rawUrl: string, options?: FetchBinaryOptions): Promise<{
    bytes: Uint8Array;
    contentType: string;
    finalUrl: string;
}>;
export declare function downloadAttachments(attachments: ReadonlyArray<RawAttachment | QuotedAttachment>, mediaDir: string, options?: {
    maxBytes?: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    logger?: Logger;
    fetchImpl?: typeof fetch;
}): Promise<DownloadAttachmentsResult>;
//# sourceMappingURL=downloader.d.ts.map
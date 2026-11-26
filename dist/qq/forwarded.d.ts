import type { Context } from '@deepseek-ai/cordis';
import type { Logger } from '../types.ts';
export type ForwardItemType = 'text' | 'image' | 'file' | 'voice' | 'video' | 'forward' | 'unknown';
export interface ParsedForwardItem {
    type: ForwardItemType;
    senderName: string;
    senderId?: string;
    timeText?: string;
    text?: string;
    url?: string;
    filename?: string;
    forwardId?: string;
    items?: ParsedForwardItem[];
}
export interface ParsedForwardSummary {
    forwardId?: string;
    totalItems: number;
    textSummary: string;
    imageUrls: Array<{
        filename: string;
        url: string;
    }>;
}
export declare function summarizeForwardedRaw(rawPayload: unknown): ParsedForwardSummary | undefined;
export interface ForwardToolHost {
    readonly ctx: Context;
    resolveApiGateway(): {
        get<T = unknown>(path: string, query?: Record<string, string | number | boolean>): Promise<T>;
    } | undefined;
    logger?: Logger;
}
export declare function registerForwardTool(host: ForwardToolHost): void;
export declare function resolveAttachmentDisplayName(filePath: string): string;
//# sourceMappingURL=forwarded.d.ts.map
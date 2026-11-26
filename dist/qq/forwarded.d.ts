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
    contentType?: string;
    filename?: string;
    forwardId?: string;
    items?: ParsedForwardItem[];
}
export interface ExtractedInlineAttachment {
    contentType: string;
    filename?: string;
    url: string;
    asrText?: string;
    voiceWavUrl?: string;
    width?: number;
    height?: number;
    size?: number;
    kind: 'image' | 'voice' | 'video' | 'file' | 'forward';
}
export interface ParsedForwardSummary {
    forwardId?: string;
    forwardIds: string[];
    totalItems: number;
    textSummary: string;
    imageUrls: Array<{
        filename: string;
        url: string;
    }>;
    attachments: ExtractedInlineAttachment[];
    hasUnexpandedNestedForward: boolean;
}
export declare function extractInlineAttachmentsFromText(text: string): {
    attachments: ExtractedInlineAttachment[];
    forwardIds: string[];
    hasUnexpandedNestedForward: boolean;
};
export declare function rewriteInlineAttachmentUrls(text: string, replacements: ReadonlyMap<string, string>): string;
export declare function parseMultiMsgTextOrXml(rawText: string, depth?: number): ParsedForwardSummary | undefined;
export declare function extractAllMsgElements(msgElements: unknown, rawPayload?: unknown): {
    combinedText?: string;
    attachments: ExtractedInlineAttachment[];
    forwardIds: string[];
    hasUnexpandedNestedForward: boolean;
};
export declare function summarizeForwardedRaw(rawPayload: unknown): ParsedForwardSummary | undefined;
export declare function tryParseNestedForwardBytes(bytes: Uint8Array, filename: string, contentType: string): ParsedForwardSummary | undefined;
export interface ApiGatewayLike {
    get<T = unknown>(path: string, query?: Record<string, string | number | boolean>): Promise<T>;
}
export declare function fetchForwardById(api: ApiGatewayLike, forwardId: string, scope?: 'c2c' | 'group', targetId?: string): Promise<ParsedForwardSummary | undefined>;
export interface ForwardToolHost {
    readonly ctx: Context;
    resolveApiGateway(): ApiGatewayLike | undefined;
    logger?: Logger;
}
export declare function registerForwardTool(host: ForwardToolHost): void;
export declare function resolveAttachmentDisplayName(filePath: string): string;
//# sourceMappingURL=forwarded.d.ts.map
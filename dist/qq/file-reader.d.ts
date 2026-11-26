import type { Context } from '@deepseek-ai/cordis';
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment';
import '@deepseek-ai/dsh-attachment';
export interface ProcessedFileAttachment {
    filename: string;
    localPath: string;
    size: number;
    fileRef?: FileAttachmentRef;
    previewText?: string;
    summaryNote?: string;
}
export declare function processInboundFileAttachment(options: {
    ctx: Context;
    filename: string;
    localPath: string;
    contentType: string;
    bytes: Uint8Array;
}): Promise<ProcessedFileAttachment>;
//# sourceMappingURL=file-reader.d.ts.map
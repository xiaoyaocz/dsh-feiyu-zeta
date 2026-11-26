import type { MediaConfig } from '../config.ts';
import type { CompanionRuntime, MediaSenderLike } from '../core/runtime.ts';
import type { Logger, ReplyTarget } from '../types.ts';
export declare function sendMediaFile(options: {
    mediaSender: MediaSenderLike;
    target: ReplyTarget;
    filePath: string;
    mediaConfig: MediaConfig;
    logger?: Logger;
}): Promise<{
    outcome: 'sent' | 'missing' | 'failed';
    fileUuid?: string;
    messageId?: string;
    error?: string;
}>;
export declare function registerSendFileTool(runtime: CompanionRuntime): void;
export declare function startMediaCleanup(mediaRoot: string, ttlHours: number, logger?: Logger): () => void;
//# sourceMappingURL=media-send.d.ts.map
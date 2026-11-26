import type { Context } from '@deepseek-ai/cordis';
import { type ImageBlock } from '@deepseek-ai/dsh-llm';
import type { VisionConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { Logger } from '../types.ts';
export declare function modelSupportsImage(ctx: Context, provider: string | undefined, model: string | undefined, signal?: AbortSignal): Promise<boolean>;
export declare function loadImageAttachmentBlock(ctx: Context, imagePath: string, filename?: string): Promise<{
    block?: ImageBlock;
    reason?: string;
}>;
export declare function describeImageWithVision(options: {
    ctx: Context;
    visionConfig: VisionConfig;
    imagePath: string;
    mediaDir?: string;
    prompt?: string;
    resolveVisionRoute?: (explicit?: {
        provider?: string;
        model?: string;
    }) => Promise<{
        provider: string;
        model: string;
    } | undefined>;
    signal?: AbortSignal;
    logger?: Logger;
}): Promise<{
    ok: boolean;
    description?: string;
    localPath?: string;
    error?: string;
}>;
export declare function registerVisionTool(runtime: CompanionRuntime, getVisionConfig: () => VisionConfig, resolveVisionRoute?: (explicit?: {
    provider?: string;
    model?: string;
}) => Promise<{
    provider: string;
    model: string;
} | undefined>): void;
//# sourceMappingURL=vision.d.ts.map
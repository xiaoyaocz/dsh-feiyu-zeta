import type { Context } from '@deepseek-ai/cordis';
import '@deepseek-ai/dsh-config-editor';
import type { ImQQBotConfig } from '../config.ts';
import type { Logger } from '../types.ts';
export declare function readProfileEntryConfig(profileDir: string): Record<string, unknown> | undefined;
export declare function findProfileEntryValue(profileDir: string, entryId: string): Record<string, unknown> | undefined;
export declare function updatePluginConfig(ctx: Context, patch: Partial<ImQQBotConfig>, options?: {
    profileDir?: string;
    logger?: Logger;
}): Promise<boolean>;
export declare function persistQqCredentials(ctx: Context, appId: string, appSecret: string, options?: {
    userOpenid?: string;
    profileDir?: string;
    logger?: Logger;
}): Promise<boolean>;
//# sourceMappingURL=persist.d.ts.map
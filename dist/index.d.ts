import type { Context } from '@deepseek-ai/cordis';
import { type ImQQBotConfig } from './config.ts';
export declare const name = "dsh-feiyu-zeta";
export declare const Config: import("@deepseek-ai/schemastery").default<ImQQBotConfig>;
export declare const inject: string[];
export declare function apply(ctx: Context, config: ImQQBotConfig): Promise<void>;
export * from './config.ts';
export * from './core/index.ts';
export * from './memory/index.ts';
export * from './persona/index.ts';
export * from './modules/index.ts';
export * from './qq/index.ts';
export * from './setup/index.ts';
export * from './shared/index.ts';
export * from './types.ts';
//# sourceMappingURL=index.d.ts.map
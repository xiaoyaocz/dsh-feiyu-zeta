import type { Context } from '@deepseek-ai/cordis';
import { type Config as ScheduleConfig } from '@deepseek-ai/dsh-schedule';
import '@deepseek-ai/dsh-storage-domain';
export declare const name = "schedule-bridge";
export declare const inject: string[];
export declare const Config: import("@deepseek-ai/schemastery").default<ScheduleConfig>;
export declare function applyStagedScheduleDomainRestore(ctx: Context, dataDir?: string): Promise<number>;
export declare function apply(ctx: Context, config: ScheduleConfig): Promise<void>;
//# sourceMappingURL=schedule-bridge.d.ts.map
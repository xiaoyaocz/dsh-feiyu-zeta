import type { Context } from '@deepseek-ai/cordis';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
/**
 * Normalize an arbitrary runtime value into strictly lossless JSON
 * compatible with `@deepseek-ai/dsh-util-values` (`snapshotJsonValue` / `isJsonValue`):
 * - omits object keys whose values are `undefined`, `function`, or `symbol`
 * - replaces `NaN`, `+/-Infinity`, and `-0` with `null` or `0`
 * - produces dense plain arrays and plain `Object.prototype` records without cycles
 */
export declare function toLosslessJson(value: unknown, seen?: WeakSet<object>): unknown;
export declare function toLosslessJsonObject(value: unknown): Record<string, unknown>;
export interface CompanionToolDefinition<TArgs = any, TExec = any> {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    execute: (args: TArgs, exec: TExec) => unknown | Promise<unknown>;
    render?: (args: TArgs, value: unknown) => ContentBlock[];
}
export declare function registerJsonTool<TArgs = any, TExec = any>(ctx: Context, def: CompanionToolDefinition<TArgs, TExec>): void;
//# sourceMappingURL=tool-output.d.ts.map
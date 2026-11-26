import type { Context } from '@deepseek-ai/cordis';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';

/**
 * Normalize an arbitrary runtime value into strictly lossless JSON
 * compatible with `@deepseek-ai/dsh-util-values` (`snapshotJsonValue` / `isJsonValue`):
 * - omits object keys whose values are `undefined`, `function`, or `symbol`
 * - replaces `NaN`, `+/-Infinity`, and `-0` with `null` or `0`
 * - produces dense plain arrays and plain `Object.prototype` records without cycles
 */
export function toLosslessJson(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null) return null;
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return value;
  if (kind === 'number') {
    const num = value as number;
    if (!Number.isFinite(num)) return null;
    return Object.is(num, -0) ? 0 : num;
  }
  if (kind === 'bigint') return (value as bigint).toString();
  if (kind !== 'object') return null;

  const obj = value as object;
  if (obj instanceof Date) {
    return Number.isFinite(obj.getTime()) ? obj.toISOString() : null;
  }
  if (seen.has(obj)) return null;

  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      const len = obj.length;
      const out = new Array<unknown>(len);
      for (let i = 0; i < len; i += 1) {
        if (!Object.prototype.hasOwnProperty.call(obj, i)) {
          out[i] = null;
          continue;
        }
        const item = obj[i];
        const itemKind = typeof item;
        if (itemKind === 'undefined' || itemKind === 'function' || itemKind === 'symbol') {
          out[i] = null;
        } else {
          out[i] = toLosslessJson(item, seen);
        }
      }
      return out;
    }

    const out: Record<string, unknown> = {};
    for (const key of Object.keys(obj)) {
      const prop = (obj as Record<string, unknown>)[key];
      const propKind = typeof prop;
      if (propKind === 'undefined' || propKind === 'function' || propKind === 'symbol') {
        continue;
      }
      out[key] = toLosslessJson(prop, seen);
    }
    return out;
  } finally {
    seen.delete(obj);
  }
}

export function toLosslessJsonObject(value: unknown): Record<string, unknown> {
  const normalized = toLosslessJson(value);
  if (normalized && typeof normalized === 'object' && !Array.isArray(normalized)) {
    return normalized as Record<string, unknown>;
  }
  return { value: normalized };
}

export interface CompanionToolDefinition<TArgs = any, TExec = any> {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: TArgs, exec: TExec) => unknown | Promise<unknown>;
  render?: (args: TArgs, value: unknown) => ContentBlock[];
}

export function registerJsonTool<TArgs = any, TExec = any>(
  ctx: Context,
  def: CompanionToolDefinition<TArgs, TExec>,
): void {
  const tools = (ctx as unknown as {
    get?(name: string): { register(definition: unknown): unknown } | undefined;
  }).get?.('tools');
  if (!tools) return;

  tools.register({
    name: def.name,
    description: def.description,
    parameters: def.parameters,
    output: {
      schema: { type: 'object' },
      render: def.render ?? ((_args: unknown, value: unknown): ContentBlock[] => [
        { type: 'text', text: JSON.stringify(value) },
      ]),
    },
    execute: async (args: TArgs, exec: TExec) => {
      const result = await def.execute(args, exec);
      return toLosslessJsonObject(result);
    },
  });
}

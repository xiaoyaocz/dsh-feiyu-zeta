const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

export const SENSITIVE_SETTINGS_NOTICE = '修改运行配置将直接生效并持久化';

export function mergeSettingsPatch(base: unknown, patch: unknown): unknown {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !base || typeof base !== 'object' || Array.isArray(base)) {
    return patch;
  }
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (FORBIDDEN.has(key) || value === undefined) continue;
    result[key] = mergeSettingsPatch(result[key], value);
  }
  return result;
}

export function applySettingsPatch<T>(base: T, patch: Record<string, unknown>): T {
  return mergeSettingsPatch(base, patch) as T;
}

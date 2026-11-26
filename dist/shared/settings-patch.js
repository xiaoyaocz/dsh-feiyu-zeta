const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
export const SENSITIVE_SETTINGS_NOTICE = '修改运行配置将直接生效并持久化';
export function mergeSettingsPatch(base, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !base || typeof base !== 'object' || Array.isArray(base)) {
        return patch;
    }
    const result = { ...base };
    for (const [key, value] of Object.entries(patch)) {
        if (FORBIDDEN.has(key) || value === undefined)
            continue;
        result[key] = mergeSettingsPatch(result[key], value);
    }
    return result;
}
export function applySettingsPatch(base, patch) {
    return mergeSettingsPatch(base, patch);
}
//# sourceMappingURL=settings-patch.js.map
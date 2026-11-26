const VALID_MODES = new Set(['danger-full-access', 'workspace-write', 'read-only']);
const appliedModes = new WeakMap();
function asMode(value) {
    return typeof value === 'string' && VALID_MODES.has(value)
        ? value
        : undefined;
}
function readEventField(events, eventType, key) {
    for (let i = events.length - 1; i >= 0; i -= 1) {
        const ev = events[i];
        if (!ev || ev.type !== eventType)
            continue;
        const candidate = ev.data?.[key];
        const mode = asMode(candidate);
        if (mode)
            return mode;
    }
    return undefined;
}
/**
 * Initialize a created/resumed session's permission preset & sandbox mode once
 * per live session instance without overriding subsequent manual UI switches.
 */
export function ensureSessionPermissionMode(ctx, agent, mode) {
    const session = agent?.session;
    if (!session || typeof session.append !== 'function')
        return false;
    if (appliedModes.get(session) === mode)
        return false;
    let currentPreset;
    let currentSandbox;
    try {
        const permissionPresets = ctx.get?.('permissionPresets');
        currentPreset = asMode(permissionPresets?.current?.(session));
    }
    catch {
        currentPreset = undefined;
    }
    try {
        const sandboxPolicy = ctx.get?.('sandboxPolicy');
        currentSandbox = asMode(sandboxPolicy?.overrideOf?.(session));
    }
    catch {
        currentSandbox = undefined;
    }
    const events = session.snapshotEvents?.() ?? session.events ?? [];
    if (!currentPreset && events.length) {
        currentPreset = readEventField(events, 'permission/preset', 'preset');
    }
    if (!currentSandbox && events.length) {
        currentSandbox = readEventField(events, 'sandbox/mode', 'mode');
    }
    appliedModes.set(session, mode);
    let changed = false;
    if (currentPreset !== mode) {
        session.append('permission/preset', { preset: mode });
        changed = true;
    }
    if (currentSandbox !== mode) {
        session.append('sandbox/mode', { mode });
        changed = true;
    }
    return changed;
}
//# sourceMappingURL=session-permissions.js.map
import type { Context } from '@deepseek-ai/cordis';
import type { DshAgent, SessionEventLike } from './session-types.ts';

export type SessionPermissionMode = 'danger-full-access' | 'workspace-write' | 'read-only';

const VALID_MODES = new Set<SessionPermissionMode>(['danger-full-access', 'workspace-write', 'read-only']);
const appliedModes = new WeakMap<object, SessionPermissionMode>();

function asMode(value: unknown): SessionPermissionMode | undefined {
  return typeof value === 'string' && VALID_MODES.has(value as SessionPermissionMode)
    ? (value as SessionPermissionMode)
    : undefined;
}

function readEventField(events: readonly SessionEventLike[], eventType: string, key: 'preset' | 'mode'): SessionPermissionMode | undefined {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    if (!ev || ev.type !== eventType) continue;
    const candidate = ev.data?.[key];
    const mode = asMode(candidate);
    if (mode) return mode;
  }
  return undefined;
}

/**
 * Initialize a created/resumed session's permission preset & sandbox mode once
 * per live session instance without overriding subsequent manual UI switches.
 */
export function ensureSessionPermissionMode(
  ctx: Context,
  agent: DshAgent | undefined,
  mode: SessionPermissionMode,
): boolean {
  const session = agent?.session;
  if (!session || typeof session.append !== 'function') return false;
  if (appliedModes.get(session) === mode) return false;

  let currentPreset: SessionPermissionMode | undefined;
  let currentSandbox: SessionPermissionMode | undefined;

  try {
    const permissionPresets = (ctx as unknown as { get?(name: string): unknown }).get?.('permissionPresets') as
      | { current?(s: unknown): unknown }
      | undefined;
    currentPreset = asMode(permissionPresets?.current?.(session));
  } catch {
    currentPreset = undefined;
  }

  try {
    const sandboxPolicy = (ctx as unknown as { get?(name: string): unknown }).get?.('sandboxPolicy') as
      | { overrideOf?(s: unknown): unknown }
      | undefined;
    currentSandbox = asMode(sandboxPolicy?.overrideOf?.(session));
  } catch {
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

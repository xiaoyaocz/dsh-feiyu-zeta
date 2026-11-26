import type { Context } from '@deepseek-ai/cordis';
import type { DshAgent } from './session-types.ts';
export type SessionPermissionMode = 'danger-full-access' | 'workspace-write' | 'read-only';
/**
 * Initialize a created/resumed session's permission preset & sandbox mode once
 * per live session instance without overriding subsequent manual UI switches.
 */
export declare function ensureSessionPermissionMode(ctx: Context, agent: DshAgent | undefined, mode: SessionPermissionMode): boolean;
//# sourceMappingURL=session-permissions.d.ts.map
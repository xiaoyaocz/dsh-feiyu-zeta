import { describe, expect, it } from 'vitest';
import { requestAuthority, splitRequestBatches, toolDenial } from './permissions.ts';
import { ToolCapabilityRegistry } from './tool-capabilities.ts';

describe('core/permissions', () => {
  it('isolates administrators from ordinary group batches', () => {
    const msgs = [
      { senderId: 'u1', text: 'hi' },
      { senderId: 'admin_1', text: 'check' },
      { senderId: 'admin_1', text: 'status' },
      { senderId: 'u2', text: 'yo' },
    ];
    const batches = splitRequestBatches(msgs, (m) => m.senderId, (id) => id === 'admin_1');
    expect(batches).toHaveLength(3);
    expect(batches[0]).toHaveLength(1);
    expect(batches[1]).toHaveLength(2);
    expect(batches[2]).toHaveLength(1);
  });

  it('merges mixed admin and ordinary group bursts when mergeMixed is true and downgrades authority safely', () => {
    const msgs = [
      { senderId: 'u1', messageId: 'm1', text: 'hi' },
      { senderId: 'admin_1', messageId: 'm2', text: 'lol' },
      { senderId: 'u2', messageId: 'm3', text: 'yo' },
    ];
    const batches = splitRequestBatches(
      msgs,
      (m) => m.senderId,
      (id) => id === 'admin_1',
      { mergeMixed: true },
    );
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(3);

    const mixedAuth = requestAuthority('app', batches[0]!, ['admin_1']);
    expect(mixedAuth.administrator).toBe(false);

    const soloAdminAuth = requestAuthority('app', [msgs[1]!], ['admin_1']);
    expect(soloAdminAuth.administrator).toBe(true);
  });

  it('enforces chat_skip silence, ordinary vs admin privileges, and autonomous life boundaries', () => {
    const ordinaryAuth = requestAuthority('app', [{ senderId: 'user1', messageId: 'm1', text: 'hi' }], ['admin1']);
    const adminAuth = requestAuthority('app', [{ senderId: 'admin1', messageId: 'm2', text: 'cmd' }], ['admin1']);

    // chat_skip blocks outgoing sends
    expect(toolDenial('meme_send', ordinaryAuth, true, 'qq')).toContain('保持沉默');
    expect(toolDenial('qq_send_file', adminAuth, true, 'qq')).toContain('保持沉默');

    // Business tools work for ordinary users when not skipped
    expect(toolDenial('meme_send', ordinaryAuth, false, 'qq')).toBeUndefined();
    expect(toolDenial('memory_remember', ordinaryAuth, false, 'qq')).toBeUndefined();

    // Sensitive host tools denied for ordinary users and legacy life agent, allowed for admin
    expect(toolDenial('bash', ordinaryAuth, false, 'qq')).toBeDefined();
    expect(toolDenial('zeta_settings_update', undefined, false, 'life')).toContain('自主生活');
    expect(toolDenial('bash', adminAuth, false, 'qq')).toBeUndefined();

    // Elevated life full-access allows host/plugin tools while still protecting config/plugin lifecycle tools
    expect(toolDenial('android_devices', undefined, false, 'life', undefined, { lifeFullAccess: true })).toBeUndefined();
    expect(toolDenial('bash', undefined, false, 'life', undefined, { lifeFullAccess: true })).toBeUndefined();
    expect(toolDenial('zeta_settings_update', undefined, false, 'life', undefined, { lifeFullAccess: true })).toContain('自主生活');
    expect(toolDenial('plugin_install', undefined, false, 'life', undefined, { lifeFullAccess: true })).toContain('自主生活');
  });

  it('rejects sensitive tool names inside ToolCapabilityRegistry', () => {
    const reg = new ToolCapabilityRegistry();
    expect(() =>
      reg.register({ name: 'zeta_settings_update' } as never, 'transform'),
    ).toThrow(/敏感工具/);
  });
});

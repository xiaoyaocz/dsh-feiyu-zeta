import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { persistQqCredentials, readProfileEntryConfig, updatePluginConfig } from './persist.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('setup/persist', () => {
  it('persists QQ credentials and plugin config cleanly in cordis.patch.yml while preserving other entries', async () => {
    const profileDir = mkdtempSync(join(tmpdir(), 'feiyu-persist-'));
    tempDirs.push(profileDir);

    const patchPath = join(profileDir, 'cordis.patch.yml');
    writeFileSync(
      patchPath,
      [
        '- id: agent-default-model',
        '  name: "@deepseek-ai/dsh-agent-default-model"',
        '  config:',
        '    provider: deepseek-account',
        '    model: deepseek-flash',
        '- id: im-qqbot',
        '  config:',
        '    requireMention: true',
        '    access:',
        '      c2cMode: disabled',
        '      c2cAllow: []',
        '      groupMode: disabled',
        '      groupAllow: []',
        '',
      ].join('\n'),
      'utf8',
    );

    const fakeCtx = { get: () => undefined } as never;
    const savedCreds = await persistQqCredentials(fakeCtx, '102030', 'secret-abc', {
      userOpenid: 'user-openid-1',
      profileDir,
    });
    expect(savedCreds).toBe(true);

    const savedCfg = await updatePluginConfig(
      fakeCtx,
      {
        requireMention: false,
        access: { c2cMode: 'open', c2cAllow: [], groupMode: 'open', groupAllow: [] },
      },
      { profileDir },
    );
    expect(savedCfg).toBe(true);

    const cfg = readProfileEntryConfig(profileDir);
    expect(cfg?.appId).toBe('102030');
    expect(cfg?.appSecret).toBe('secret-abc');
    expect(cfg?.requireMention).toBe(false);
    expect((cfg?.access as { c2cMode?: string }).c2cMode).toBe('open');

    const raw = readFileSync(patchPath, 'utf8');
    expect(raw).toContain('agent-default-model');
    expect(raw).toContain('deepseek-account');
  });
});

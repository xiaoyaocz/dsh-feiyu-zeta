import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, inspectEncryptedBackup, openEncryptedBackup, sealEncryptedBackup } from './backup-archive.ts';
import { MemeManager } from './memes.ts';
import { PersonaPhotoStore } from './persona-photo.ts';
import { BUILTIN_VOICE_OPTIONS, normalizeMinimaxEmotion, synthesizeMimoTts, synthesizeMinimaxTts } from './speech.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const SAMPLE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('modules', () => {
  it('loads 24 built-in memes, learns shared memes, and exports/imports ZIP cleanly', async () => {
    const dir1 = mkdtempSync(join(tmpdir(), 'feiyu-meme1-'));
    const dir2 = mkdtempSync(join(tmpdir(), 'feiyu-meme2-'));
    tempDirs.push(dir1, dir2);

    const mgr1 = new MemeManager(dir1);
    await mgr1.init();
    const initial = mgr1.list();
    expect(initial.memes.length).toBeGreaterThanOrEqual(24);
    expect(mgr1.search('得意').length).toBeGreaterThanOrEqual(1);

    const added = await mgr1.addBytes(SAMPLE_PNG, {
      fileName: 'wink.png',
      tag: 'cute',
      caption: 'wink 卖萌',
      keywords: 'wink 可爱',
    });
    expect(added.source).toBe('shared');

    const zipBytes = await mgr1.exportSharedZip();
    mgr1.close();

    const mgr2 = new MemeManager(dir2);
    await mgr2.init();
    const res = await mgr2.importZip(zipBytes);
    expect(res.imported).toBe(1);
    expect(mgr2.search('wink').some((m) => m.source === 'shared')).toBe(true);
    mgr2.close();
  });

  it('stores persona photo and refuses non-image payloads', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-photo-'));
    tempDirs.push(dir);
    const store = await PersonaPhotoStore.open(dir);

    await expect(store.setPhoto(Buffer.from('not-an-image'), 'bad.txt')).rejects.toThrow(/只支持/);
    await store.setPhoto(SAMPLE_PNG, 'avatar.png', '蓝色挑染短发少女');
    expect(store.get()?.description).toBe('蓝色挑染短发少女');
    await store.remove();
    expect(store.get()).toBeUndefined();
  });

  it('includes official MiMo v2.5 and MiniMax system voice presets', () => {
    const mimoIds = BUILTIN_VOICE_OPTIONS.filter((v) => v.provider === 'mimo').map((v) => v.id);
    const minimaxIds = BUILTIN_VOICE_OPTIONS.filter((v) => v.provider === 'minimax').map((v) => v.id);
    expect(mimoIds).toEqual(expect.arrayContaining(['mimo_default', '冰糖', '茉莉', '苏打', '白桦', 'Mia', 'Chloe', 'Milo', 'Dean']));
    expect(minimaxIds).toEqual(expect.arrayContaining(['female-shaonv', 'Chinese (Mandarin)_Warm_Girl', 'Cantonese_GentleLady', 'Japanese_GentleButler', 'English_Graceful_Lady']));
  });

  it('synthesizes MiMo and MiniMax TTS responses cleanly', async () => {
    const fakeMp3 = Buffer.from('49443303000000000000', 'hex');

    const mimoRes = await synthesizeMimoTts({
      apiKey: 'k1',
      model: 'mimo-v2.5-tts',
      voice: 'mimo_default',
      text: '早安',
      speed: 1,
      emotion: '开心',
      timeoutMs: 5000,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { audio: { data: fakeMp3.toString('base64') } } }] }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });
    expect(Buffer.from(mimoRes.bytes)).toEqual(fakeMp3);

    const mmRes = await synthesizeMinimaxTts({
      apiKey: 'k2',
      model: 'speech-2.8-hd',
      voice: 'female-shaonv',
      text: '晚安',
      speed: 1,
      timeoutMs: 5000,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ base_resp: { status_code: 0 }, data: { audio: fakeMp3.toString('hex') } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    });
    expect(Buffer.from(mmRes.bytes)).toEqual(fakeMp3);

    expect(normalizeMinimaxEmotion('开心')).toBe('happy');
    expect(normalizeMinimaxEmotion('温柔')).toBe('calm');
    expect(normalizeMinimaxEmotion('小声')).toBe('whisper');
    expect(normalizeMinimaxEmotion('Surprised')).toBe('surprised');
    expect(normalizeMinimaxEmotion('随便说说看')).toBeUndefined();

    const sentEmotions: Array<string | undefined> = [];
    const fallbackRes = await synthesizeMinimaxTts({
      apiKey: 'k2',
      model: 'speech-2.8-hd',
      voice: 'qiaopi_mengmei',
      text: '早上好',
      speed: 1,
      emotion: '开心',
      timeoutMs: 5000,
      fetchImpl: async (_url, init) => {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { voice_setting?: { emotion?: string } };
        sentEmotions.push(parsed.voice_setting?.emotion);
        if (parsed.voice_setting?.emotion !== undefined) {
          return new Response(
            JSON.stringify({ base_resp: { status_code: 2013, status_msg: 'invalid params, emotion not supported' } }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ base_resp: { status_code: 0 }, data: { audio: fakeMp3.toString('hex') } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    expect(sentEmotions).toEqual(['happy', undefined]);
    expect(Buffer.from(fallbackRes.bytes)).toEqual(fakeMp3);
  });

  it('seals, inspects, and opens v2 AES-256-GCM encrypted backup archives', async () => {
    const manifest = { format: BACKUP_FORMAT, companionName: '小鲸鱼', entryCount: 2 };
    const sealed = await sealEncryptedBackup(
      [
        { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest), 'utf8') },
        { name: 'memory/companion.db', data: Buffer.from('SQLite-placeholder', 'utf8') },
      ],
      'passphrase-1234',
    );

    const inspected = await inspectEncryptedBackup(sealed, 'passphrase-1234');
    expect(inspected.valid).toBe(true);
    expect(inspected.format).toBe(BACKUP_FORMAT);
    expect(inspected.entries).toContain('memory/companion.db');

    const opened = await openEncryptedBackup(sealed, 'passphrase-1234');
    expect(opened.get('memory/companion.db')?.toString('utf8')).toBe('SQLite-placeholder');

    await expect(openEncryptedBackup(sealed, 'wrong-password')).rejects.toThrow(/密码错误/);
  });
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { downloadAttachments, isBlockedIp, isQqCdnUrl, sniffImageMediaType } from './downloader.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('qq/downloader', () => {
  it('allows proxy Fake-IP 198.18.x.x only for trusted proxy mode while blocking RFC1918 and loopback', () => {
    expect(isBlockedIp('198.18.0.5', { allowFakeIp: true })).toBe(false);
    expect(isBlockedIp('198.19.255.10', { allowFakeIp: true })).toBe(false);
    expect(isBlockedIp('198.18.0.5', { allowFakeIp: false })).toBe(true);

    expect(isBlockedIp('127.0.0.1', { allowFakeIp: true })).toBe(true);
    expect(isBlockedIp('10.0.0.8', { allowFakeIp: true })).toBe(true);
    expect(isBlockedIp('192.168.1.20', { allowFakeIp: true })).toBe(true);
    expect(isBlockedIp('172.16.5.4', { allowFakeIp: true })).toBe(true);
    expect(isBlockedIp('::1', { allowFakeIp: true })).toBe(true);

    expect(isQqCdnUrl('https://multimedia.nt.qq.com.cn/download?appid=1')).toBe(true);
    expect(isQqCdnUrl('//gchat.qpic.cn/gchatpic_new/abc/0')).toBe(true);
    expect(isQqCdnUrl('https://example.com/a.png')).toBe(false);
  });

  it('sniffs image magic bytes on application/octet-stream and avoids filename collisions', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-dl-test-'));
    tempDirs.push(dir);

    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const gifHeader = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00]);

    expect(sniffImageMediaType(pngHeader)).toBe('image/png');
    expect(sniffImageMediaType(gifHeader)).toBe('image/gif');

    let calls = 0;
    const mockFetch: typeof fetch = async () => {
      calls += 1;
      const body = calls === 1 ? pngHeader : gifHeader;
      return new Response(body, {
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
      });
    };

    const res = await downloadAttachments(
      [
        { content_type: 'application/octet-stream', filename: 'image.dat', size: 10, url: 'https://gchat.qpic.cn/1' },
        { content_type: 'application/octet-stream', filename: 'image.dat', size: 8, url: 'https://gchat.qpic.cn/2' },
      ],
      dir,
      { fetchImpl: mockFetch },
    );

    expect(res.failures).toHaveLength(0);
    expect(res.items).toHaveLength(2);
    expect(res.items[0]!.sniffedType).toBe('image/png');
    expect(res.items[1]!.sniffedType).toBe('image/gif');
    expect(res.items[0]!.category).toBe('image');
    expect(res.items[0]!.localPath).not.toBe(res.items[1]!.localPath);
  });
});

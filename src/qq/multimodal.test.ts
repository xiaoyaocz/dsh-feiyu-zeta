import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { zipStore } from '../../vendor/dsh-meme/zip.js';
import { processInboundFileAttachment } from './file-reader.ts';
import { summarizeForwardedRaw } from './forwarded.ts';
import { OutboundBuffer, splitBubbles } from './outbound-buffer.ts';
import { transcribeInboundVoice } from './voice-asr.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('qq/multimodal', () => {
  it('extracts text previews from plain text and .docx ZIP XML files', async () => {
    const docxBytes = zipStore([
      {
        name: 'word/document.xml',
        data: Buffer.from(
          '<w:document><w:body><w:p><w:r><w:t>周会纪要 &amp; 进度</w:t></w:r></w:p><w:p><w:r><w:t>周五联调完成</w:t></w:r></w:p></w:body></w:document>',
          'utf8',
        ),
      },
    ]);

    const fakeCtx = {
      attachments: {
        async saveFile(input: { data: Uint8Array; name?: string }) {
          return { fileId: 'f1', name: input.name || 'file', byteLength: input.data.byteLength, bytes: input.data };
        },
      },
    };

    const docx = await processInboundFileAttachment({
      ctx: fakeCtx as never,
      filename: 'weekly.docx',
      localPath: '/tmp/weekly.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      bytes: docxBytes,
    });

    expect(docx.previewText).toContain('周会纪要 & 进度');
    expect(docx.previewText).toContain('周五联调完成');
    expect(docx.fileRef).toBeDefined();
  });

  it('transcribes inbound voice from QQ ASR first and falls back to MiMo ASR for WAV URLs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-voice-test-'));
    tempDirs.push(dir);

    const direct = await transcribeInboundVoice({
      filename: 'v.silk',
      contentType: 'voice',
      asrReferText: '明天一起吃午饭吗',
      mediaDir: dir,
      asrEnabled: true,
    });
    expect(direct.source).toBe('qq_asr');
    expect(direct.text).toBe('明天一起吃午饭吗');

    const wavBytes = Buffer.from('524946462600000057415645666d7420', 'hex');
    const mockFetch: typeof fetch = async (url) => {
      if (String(url).includes('multimedia.nt.qq.com.cn')) {
        return new Response(wavBytes, { status: 200, headers: { 'content-type': 'audio/wav' } });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '刚下的地铁站好多人呀' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    };

    const asr = await transcribeInboundVoice({
      filename: 'v2.silk',
      contentType: 'voice',
      voiceWavUrl: 'https://multimedia.nt.qq.com.cn/voice.wav',
      mediaDir: dir,
      asrEnabled: true,
      mimoApiKey: 'test-key',
      fetchImpl: mockFetch,
    });
    expect(asr.source).toBe('mimo_asr');
    expect(asr.text).toBe('刚下的地铁站好多人呀');
  });

  it('summarizes merged-forward QQ messages including nested images', () => {
    const summary = summarizeForwardedRaw({
      forward_id: 'fwd-99',
      messages: [
        { sender: { nickname: '小美' }, content: '你看这张图' },
        {
          sender: { nickname: '阿伟' },
          attachments: [{ content_type: 'image/png', filename: 'cat.png', url: 'https://gchat.qpic.cn/cat.png' }],
        },
      ],
    });
    expect(summary?.totalItems).toBe(2);
    expect(summary?.textSummary).toContain('[小美]: 你看这张图');
    expect(summary?.imageUrls).toEqual([{ filename: 'cat.png', url: 'https://gchat.qpic.cn/cat.png' }]);
  });

  it('splits multi-bubble ||| messages naturally while preserving fenced code blocks', () => {
    const text = [
      '哈哈哈真的假的|||等我一下我看看代码',
      '```ts',
      'const x = a ||| b;',
      '```',
      '|||看完啦，这里确实不对|||改好了发你',
    ].join('\n');

    const bubbles = splitBubbles(text, 5);
    expect(bubbles).toHaveLength(4);
    expect(bubbles[0]).toBe('哈哈哈真的假的');
    expect(bubbles[1]).toContain('const x = a ||| b;');
    expect(bubbles[2]).toBe('看完啦，这里确实不对');
    expect(bubbles[3]).toBe('改好了发你');

    const buf = new OutboundBuffer();
    buf.push('第一句|||第二句');
    expect(buf.drain(true)).toEqual(['第一句', '第二句']);
  });
});

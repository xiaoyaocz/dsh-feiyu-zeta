import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { zipStore } from '../../vendor/dsh-meme/zip.js';
import { processInboundFileAttachment } from './file-reader.ts';
import {
  extractAllMsgElements,
  extractInlineAttachmentsFromText,
  parseMultiMsgTextOrXml,
  rewriteInlineAttachmentUrls,
  summarizeForwardedRaw,
  tryParseNestedForwardBytes,
} from './forwarded.ts';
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

  it('extracts inline QQ forward attachment URLs from serialized msg_elements text and rewrites URLs', () => {
    const realWorldQuote = [
      '=== 消息 1 ===',
      '[消息内容] [群聊的聊天记录]',
      '[消息类型] 引用消息',
      '[关联消息]',
      '--- 第1条 ---',
      '[发送者] QQ用户',
      '[附件1] 类型:图片 文件名:AEA21EF84677E5F36DF896A148057A5D.jpg 尺寸:1920x1440 大小:243.0KB URL:https://multimedia.nt.qq.com.cn/download?appid=1407&amp;fileid=EhSu9V&amp;rkey=CAESM&amp;spec=0',
      '--- 第2条 ---',
      '[发送者] QQ用户',
      '[消息内容] 还是忍不住给黄鸡送钱了',
    ].join('\n');

    const extracted = extractAllMsgElements([
      { msg_idx: 'm1', content: realWorldQuote },
    ]);
    expect(extracted.hasUnexpandedNestedForward).toBe(false);
    expect(extracted.attachments).toHaveLength(1);
    expect(extracted.attachments[0]).toMatchObject({
      kind: 'image',
      contentType: 'image/jpeg',
      filename: 'AEA21EF84677E5F36DF896A148057A5D.jpg',
      width: 1920,
      height: 1440,
      url: 'https://multimedia.nt.qq.com.cn/download?appid=1407&fileid=EhSu9V&rkey=CAESM&spec=0',
    });

    const rewritten = rewriteInlineAttachmentUrls(
      realWorldQuote,
      new Map([[extracted.attachments[0]!.url, '（已下载并加载图片：AEA21EF84677E5F36DF896A148057A5D.jpg）']]),
    );
    expect(rewritten).not.toContain('URL:https://multimedia.nt.qq.com.cn');
    expect(rewritten).toContain('（已下载并加载图片：AEA21EF84677E5F36DF896A148057A5D.jpg）');
  });

  it('handles multi-element msgElements, multi-layer nested forwards, and unexpanded placeholders', () => {
    const multiLayer = extractAllMsgElements([
      {
        msg_idx: 'm1',
        content: [
          '[消息内容] [群聊的聊天记录]',
          '[关联消息]',
          '--- 第1条 ---',
          '[附件1] 类型:图片 文件名:layer1.png URL:https://multimedia.nt.qq.com.cn/download?fileid=L1',
          '--- 第2条 ---',
          '  [消息内容] [群聊的聊天记录]',
          '  [关联消息]',
          '  --- 第1条 ---',
          '  [附件1] 类型:图片 文件名:layer2.jpg URL:https://multimedia.nt.qq.com.cn/download?fileid=L2',
        ].join('\n'),
      },
      {
        msg_idx: 'm2',
        content: '第二段引用补充',
        attachments: [
          { content_type: 'image/webp', filename: 'layer1b.webp', url: 'https://gchat.qpic.cn/layer1b.webp' },
        ],
        sub_elements: [
          {
            content: '[第三层消息]',
            sub_elements: [
              {
                attachments: [{ content_type: 'image/gif', filename: 'deep3.gif', url: 'https://multimedia.nt.qq.com.cn/download?fileid=DEEP3' }],
              },
            ],
          },
        ],
      },
    ]);

    expect(multiLayer.combinedText).toContain('第二段引用补充');
    expect(multiLayer.combinedText).toContain('[第三层消息]');
    expect(multiLayer.attachments.map((a) => a.filename)).toEqual([
      'layer1.png',
      'layer2.jpg',
      'layer1b.webp',
      'deep3.gif',
    ]);
    expect(multiLayer.hasUnexpandedNestedForward).toBe(false);

    const unexpanded = extractInlineAttachmentsFromText([
      '--- 第1条 ---',
      '[发送者] 群友A',
      '[消息内容] [群聊的聊天记录]',
      '--- 第2条 ---',
      '[发送者] 群友B',
      '[消息内容] 我看看',
    ].join('\n'));
    expect(unexpanded.hasUnexpandedNestedForward).toBe(true);
  });

  it('parses QQ Ark com.tencent.multimsg JSON and MultiMsg XML payloads', () => {
    const arkPayload = JSON.stringify({
      app: 'com.tencent.multimsg',
      meta: {
        detail: {
          source: '群聊的聊天记录',
          resid: 'resid-abc-123',
          news: [{ text: '张三: 今天去吃火锅吗' }, { text: '李四: [聊天记录]' }],
        },
      },
    });
    const parsedArk = parseMultiMsgTextOrXml(arkPayload);
    expect(parsedArk?.forwardId).toBe('resid-abc-123');
    expect(parsedArk?.textSummary).toContain('张三: 今天去吃火锅吗');
    expect(parsedArk?.hasUnexpandedNestedForward).toBe(true);

    const xmlBytes = Buffer.from(
      '<msg serviceID="35" m_resid="xml-res-999"><item><title>聊天记录</title><title>小王: [图片]</title></item></msg>',
      'utf8',
    );
    const parsedXml = tryParseNestedForwardBytes(xmlBytes, 'forward.xml', 'application/xml');
    expect(parsedXml?.forwardId).toBe('xml-res-999');
    expect(parsedXml?.textSummary).toContain('小王: [图片]');
  });
});

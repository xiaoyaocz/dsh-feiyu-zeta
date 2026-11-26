import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { Logger } from '../types.ts';
import { fetchBinaryWithSafety, sanitizeAttachmentFilename, sniffAudioMediaType } from './downloader.ts';

const MIMO_CHAT_COMPLETIONS_URL = 'https://api.xiaomimimo.com/v1/chat/completions';

const AUDIO_EXT_TO_MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

export interface InboundVoiceResult {
  text?: string;
  source: 'qq_asr' | 'mimo_asr' | 'none';
  localPath?: string;
  error?: string;
}

export async function transcribeInboundVoice(options: {
  filename: string;
  contentType: string;
  url?: string;
  voiceWavUrl?: string;
  asrReferText?: string;
  mediaDir: string;
  asrEnabled: boolean;
  mimoApiKey?: string;
  model?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  logger?: Logger;
  fetchImpl?: typeof fetch;
}): Promise<InboundVoiceResult> {
  const refer = options.asrReferText?.trim();
  if (refer) {
    return { text: refer, source: 'qq_asr' };
  }

  if (!options.asrEnabled) {
    return { source: 'none' };
  }

  const downloadUrl = options.voiceWavUrl?.trim() || options.url?.trim();
  if (!downloadUrl) {
    return { source: 'none', error: '语音缺少可下载 URL' };
  }

  let bytes: Uint8Array;
  let contentType: string;
  let localPath: string | undefined;
  try {
    const fetched = await fetchBinaryWithSafety(downloadUrl, {
      maxBytes: 15 * 1024 * 1024,
      timeoutMs: options.timeoutMs ?? 20_000,
      signal: options.signal,
      fetchImpl: options.fetchImpl,
    });
    bytes = fetched.bytes;
    contentType = sniffAudioMediaType(bytes) || fetched.contentType || options.contentType || '';
    await mkdir(options.mediaDir, { recursive: true });
    const name = sanitizeAttachmentFilename(options.filename, contentType || 'audio/wav', 0);
    localPath = join(options.mediaDir, `voice-${Date.now()}-${name}`);
    await writeFile(localPath, bytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.logger?.warn(`[qq/voice-asr] 下载语音失败: ${message}`);
    return { source: 'none', error: `语音下载失败: ${message}` };
  }

  const ext = extname(options.voiceWavUrl || options.filename).toLowerCase();
  const mime = sniffAudioMediaType(bytes) || AUDIO_EXT_TO_MIME[ext] || (contentType.startsWith('audio/') ? contentType : '');
  if (!mime || mime === 'audio/silk' || ext === '.silk' || ext === '.slk' || ext === '.amr') {
    return {
      source: 'none',
      localPath,
      error: 'QQ 语音为 SILK 格式且未提供 WAV 转换链接或内置识别文本，无法直接转写',
    };
  }

  const apiKey = options.mimoApiKey?.trim();
  if (!apiKey) {
    return { source: 'none', localPath, error: '未配置 MiMo API Key，无法转写无 QQ 内置识别文本的语音' };
  }

  try {
    const fetchImpl = options.fetchImpl ?? fetch;
    const base64 = Buffer.from(bytes).toString('base64');
    const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 30_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
    const res = await fetchImpl(MIMO_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: options.model || 'mimo-v2.5-asr',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'input_audio',
                input_audio: {
                  data: `data:${mime};base64,${base64}`,
                },
              },
            ],
          },
        ],
        asr_options: { language: 'auto' },
        stream: false,
      }),
      signal,
    });

    const data = await res.json().catch(() => undefined) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    } | undefined;
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      return { source: 'none', localPath, error: `语音转写失败: ${msg}` };
    }
    const text = data?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return { source: 'none', localPath, error: '语音转写返回空文本' };
    }
    return { text, source: 'mimo_asr', localPath };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.logger?.warn(`[qq/voice-asr] MiMo ASR 失败: ${message}`);
    return { source: 'none', localPath, error: `语音转写失败: ${message}` };
  }
}

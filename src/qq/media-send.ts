import { readdir, stat, unlink } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { MediaConfig } from '../config.ts';
import type { CompanionRuntime, MediaSenderLike } from '../core/runtime.ts';
import type { Logger, ReplyTarget } from '../types.ts';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);
const VOICE_EXTS = new Set(['.silk', '.slk', '.amr', '.wav', '.mp3', '.ogg']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.avi', '.mkv']);

export async function sendMediaFile(options: {
  mediaSender: MediaSenderLike;
  target: ReplyTarget;
  filePath: string;
  mediaConfig: MediaConfig;
  logger?: Logger;
}): Promise<{ outcome: 'sent' | 'missing' | 'failed'; fileUuid?: string; messageId?: string; error?: string }> {
  if (!options.mediaConfig.enabled) {
    return { outcome: 'failed', error: '媒体发送功能未启用' };
  }
  let info;
  try {
    info = await stat(options.filePath);
  } catch {
    return { outcome: 'missing', error: `文件不存在: ${options.filePath}` };
  }
  if (!info.isFile()) {
    return { outcome: 'missing', error: `路径不是文件: ${options.filePath}` };
  }
  const maxBytes = Math.max(1, options.mediaConfig.maxMB) * 1024 * 1024;
  if (info.size > maxBytes) {
    return { outcome: 'failed', error: `文件大小超过上限 (${options.mediaConfig.maxMB} MB)` };
  }

  const ext = extname(options.filePath).toLowerCase();
  try {
    let res: { upload: { file_uuid: string }; message?: { id?: string } };
    if (IMAGE_EXTS.has(ext)) {
      res = await options.mediaSender.sendImage(options.target, { localPath: options.filePath });
    } else if (VOICE_EXTS.has(ext)) {
      res = await options.mediaSender.sendVoice(options.target, { localPath: options.filePath });
    } else if (VIDEO_EXTS.has(ext)) {
      res = await options.mediaSender.sendVideo(options.target, { localPath: options.filePath });
    } else {
      res = await options.mediaSender.sendFile(options.target, { localPath: options.filePath });
    }
    return {
      outcome: 'sent',
      fileUuid: res.upload?.file_uuid,
      messageId: res.message?.id,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    options.logger?.warn(`[qq/media-send] 发送媒体失败 (${options.filePath}): ${msg}`);
    return { outcome: 'failed', error: msg };
  }
}

export function registerSendFileTool(runtime: CompanionRuntime): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;
  tools.register({
    name: 'qq_send_file',
    description: '向 QQ 对话发送本地图片、语音、视频或文件（图片和文件发给对方时请优先使用此工具）。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '要发送的本地文件路径' },
        target: { type: 'string', description: '可选：目标会话 (c2c:<id> 或 group:<id>)；不填发往当前会话' },
        reason: { type: 'string', description: '可选：说明为什么发送这个文件' },
      },
      required: ['path'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [
        { type: 'text', text: JSON.stringify(value) },
      ],
    },
    execute: async (args: { path: string; target?: string }, exec: { agent: unknown; signal: AbortSignal }) => {
      const res = await runtime.sendFile(exec.agent, args.path, args.target, exec.signal);
      return { ok: true, ...res };
    },
  });
}

export function startMediaCleanup(mediaRoot: string, ttlHours: number, logger?: Logger): () => void {
  const ttlMs = Math.max(1, ttlHours) * 60 * 60 * 1000;
  const runOnce = async () => {
    try {
      const entries = await readdir(mediaRoot, { withFileTypes: true });
      const cutoff = Date.now() - ttlMs;
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const fullPath = join(mediaRoot, entry.name);
        const info = await stat(fullPath).catch(() => undefined);
        if (info && info.mtimeMs < cutoff) {
          await unlink(fullPath).catch(() => {});
        }
      }
    } catch (error) {
      logger?.debug(`[qq/media-send] 清理媒体缓存跳过: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  void runOnce();
  const timer = setInterval(() => {
    void runOnce();
  }, 30 * 60 * 1000);
  timer.unref?.();
  return () => clearInterval(timer);
}

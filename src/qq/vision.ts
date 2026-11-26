import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import type { ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { BlockAssembler, createUserMessage, type ContentBlock, type ImageBlock } from '@deepseek-ai/dsh-llm';
import type { VisionConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { Logger } from '../types.ts';
import {
  asSaveableImageType,
  fetchBinaryWithSafety,
  sanitizeAttachmentFilename,
  sniffImageMediaType,
} from './downloader.ts';

export async function modelSupportsImage(
  ctx: Context,
  provider: string | undefined,
  model: string | undefined,
  signal?: AbortSignal,
): Promise<boolean> {
  if (!provider || !model) return false;
  const llm = ctx.get('llm');
  if (!llm?.resolveModelInfo) return false;
  try {
    const info = await llm.resolveModelInfo(provider, model, signal);
    const modalities = (info as { inputModalities?: string[] } | undefined)?.inputModalities;
    if (!Array.isArray(modalities)) return false;
    return modalities.includes('image');
  } catch {
    return false;
  }
}

export async function loadImageAttachmentBlock(
  ctx: Context,
  imagePath: string,
  filename?: string,
): Promise<{ block?: ImageBlock; reason?: string }> {
  const attachments = (() => {
    try {
      const viaGet = (ctx as unknown as { get?(name: string): unknown }).get?.('attachments');
      if (viaGet) return viaGet;
      return (ctx as unknown as { attachments?: unknown }).attachments;
    } catch {
      return undefined;
    }
  })() as
    | {
        saveImage?(input: {
          data: Uint8Array;
          mediaType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
          name?: string;
        }): Promise<ImageAttachmentRef>;
      }
    | undefined;
  if (!attachments?.saveImage) {
    return { reason: '当前宿主未启用附件图片存储服务' };
  }

  const bytes = new Uint8Array(await readFile(imagePath));
  const ext = extname(imagePath).toLowerCase();
  const inferred =
    sniffImageMediaType(bytes)
    ?? (ext === '.png' ? 'image/png'
      : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
      : ext === '.gif' ? 'image/gif'
      : ext === '.webp' ? 'image/webp'
      : undefined);

  const mediaType = asSaveableImageType(inferred);
  if (!mediaType) {
    return { reason: `图片格式 (${inferred || ext || '未知'}) 不支持原生视觉块` };
  }

  const ref = await attachments.saveImage({
    data: bytes,
    mediaType,
    name: filename || imagePath.split(/[\\/]/).pop(),
  });
  return {
    block: {
      type: 'image',
      attachment: ref,
    },
  };
}

export async function describeImageWithVision(options: {
  ctx: Context;
  visionConfig: VisionConfig;
  imagePath: string;
  mediaDir?: string;
  prompt?: string;
  resolveVisionRoute?: (explicit?: { provider?: string; model?: string }) => Promise<{ provider: string; model: string } | undefined>;
  signal?: AbortSignal;
  logger?: Logger;
}): Promise<{ ok: boolean; description?: string; localPath?: string; error?: string }> {
  if (!options.visionConfig.enabled) {
    return { ok: false, error: '识图功能未开启' };
  }
  let provider = options.visionConfig.provider.trim();
  let model = options.visionConfig.model.trim();
  if ((!provider || !model) && options.resolveVisionRoute) {
    const autoRoute = await options.resolveVisionRoute({ provider, model }).catch(() => undefined);
    if (autoRoute) {
      provider = autoRoute.provider;
      model = autoRoute.model;
    }
  }
  if (!provider || !model) {
    return { ok: false, error: '未配置识图辅助模型且当前无可用的多模态模型' };
  }
  const llm = options.ctx.get('llm');
  if (!llm?.stream) {
    return { ok: false, error: '当前宿主未提供 LLM 服务' };
  }

  let effectivePath = options.imagePath.trim();
  let bytes: Uint8Array;
  if (/^https?:\/\//iu.test(effectivePath)) {
    try {
      const downloaded = await fetchBinaryWithSafety(effectivePath, {
        maxBytes: options.visionConfig.maxBytes,
        timeoutMs: Math.min(30_000, Math.max(5_000, options.visionConfig.timeoutMs)),
        signal: options.signal,
      });
      bytes = downloaded.bytes;
      const sniffed = sniffImageMediaType(bytes);
      const mime = sniffed || downloaded.contentType || 'image/jpeg';
      const saveDir = options.mediaDir || join(tmpdir(), 'feiyu-vision');
      await mkdir(saveDir, { recursive: true });
      const safeName = sanitizeAttachmentFilename(undefined, mime, 0);
      effectivePath = join(saveDir, `vision-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeName}`);
      await writeFile(effectivePath, bytes);
    } catch (error) {
      return { ok: false, error: `下载图片失败: ${error instanceof Error ? error.message : String(error)}` };
    }
  } else {
    try {
      bytes = new Uint8Array(await readFile(effectivePath));
    } catch (error) {
      return { ok: false, error: `读取图片失败: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  if (bytes.byteLength > options.visionConfig.maxBytes) {
    return { ok: false, error: `图片大小超过识图上限 (${options.visionConfig.maxBytes} 字节)` };
  }

  const loaded = await loadImageAttachmentBlock(options.ctx, effectivePath);
  if (!loaded.block) {
    return { ok: false, error: loaded.reason || '图片编码不受视觉模型支持' };
  }

  const timeoutSignal = AbortSignal.timeout(Math.max(3000, options.visionConfig.timeoutMs));
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  try {
    const userMessage = createUserMessage({
      content: [
        loaded.block,
        {
          type: 'text',
          text: options.prompt?.trim() || options.visionConfig.defaultPrompt,
        },
      ],
      source: { kind: 'companion-vision' },
    });

    const assembler = new BlockAssembler();
    for await (const chunk of llm.stream({
      provider,
      model,
      system: '请客观、准确、细节丰富地描述图片中的所有文字、人物表情、动作、构图与细节，直接给出描述结果。',
      messages: [userMessage],
      maxTokens: Math.max(200, options.visionConfig.maxTokens),
      signal,
    })) {
      assembler.push(chunk);
    }

    if (assembler.finish.kind === 'error' || assembler.finish.kind === 'aborted') {
      return { ok: false, error: assembler.finish.failure.message };
    }

    const description = assembler.blocks()
      .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();

    if (!description) {
      return { ok: false, error: '识图模型返回了空描述' };
    }
    return { ok: true, description, localPath: effectivePath };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.logger?.warn(`[qq/vision] 识图失败: ${message}`);
    return { ok: false, error: message };
  }
}

export function registerVisionTool(
  runtime: CompanionRuntime,
  getVisionConfig: () => VisionConfig,
  resolveVisionRoute?: (explicit?: { provider?: string; model?: string }) => Promise<{ provider: string; model: string } | undefined>,
): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;
  tools.register({
    name: 'inspect_image',
    description: '当消息里的图片需要更细致地阅读细节、或当前对话模型不支持直接看图时，用辅助视觉模型查看本地图片或图片 URL 内容。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '本地图片绝对路径或 http(s):// 图片下载链接' },
        prompt: { type: 'string', description: '可选：希望重点看什么问题' },
      },
      required: ['path'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { path: string; prompt?: string }, exec: { agent: unknown; signal: AbortSignal }) => {
      return describeImageWithVision({
        ctx: runtime.ctx,
        visionConfig: getVisionConfig(),
        imagePath: args.path,
        mediaDir: join(runtime.dataDir, 'qq-media'),
        prompt: args.prompt,
        resolveVisionRoute,
        signal: exec.signal,
      });
    },
  });
}

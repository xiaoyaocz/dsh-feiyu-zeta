import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { spaceDirectory } from '../core/state.ts';
import { fetchBinaryWithSafety, sniffImageMediaType } from '../qq/downloader.ts';
import {
  buildImageGenerationRequestBody,
  type ImageBackground,
  type ImageComplexity,
  type ImageGptVersion,
  type ImageModeration,
  type ImageOutputFormat,
  type ImageQuality,
  type ImageResolution,
  type ImageSvgReasoningEffort,
} from '../shared/image-models.ts';
import type { PersonaPhotoStore } from './persona-photo.ts';

export interface GeneratedImageItem {
  fileName: string;
  filePath: string;
  prompt: string;
  selfPortrait: boolean;
  createdAt: number;
  size: number;
  model?: string;
}

export interface GeneratedImageResult extends GeneratedImageItem {
  items: GeneratedImageItem[];
  taskId?: string;
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('aborted'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function detectImageExtension(bytes: Uint8Array, contentType?: string, requestedFormat?: string): string {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('svg') || requestedFormat === 'svg') {
    const head = Buffer.from(bytes.subarray(0, 256)).toString('utf8').trimStart();
    if (head.startsWith('<svg') || head.startsWith('<?xml') || ct.includes('svg')) {
      return '.svg';
    }
  }
  const mime = sniffImageMediaType(bytes);
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/gif') return '.gif';
  if (mime === 'image/png') return '.png';
  if (ct.includes('gif')) return '.gif';
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('webp')) return '.webp';
  return '.png';
}

function extractTaskUrls(task: Record<string, unknown>): string[] {
  const urls: string[] = [];
  const result = task.result as Record<string, unknown> | undefined;
  const images = (Array.isArray(result?.images) ? result.images : undefined)
    ?? (Array.isArray(task.images) ? task.images : undefined)
    ?? (Array.isArray(task.output) ? task.output : undefined);

  if (images) {
    for (const entry of images) {
      if (typeof entry === 'string' && entry.trim()) {
        urls.push(entry.trim());
        continue;
      }
      if (entry && typeof entry === 'object') {
        const u = (entry as { url?: unknown }).url;
        if (typeof u === 'string' && u.trim()) {
          urls.push(u.trim());
        } else if (Array.isArray(u)) {
          for (const item of u) {
            if (typeof item === 'string' && item.trim()) urls.push(item.trim());
          }
        }
      }
    }
  }

  if (typeof task.url === 'string' && task.url.trim()) {
    urls.push(task.url.trim());
  }
  return [...new Set(urls)];
}

export class ImageManager {
  readonly outputDir: string;
  private readonly recordsPath: string;
  private records: GeneratedImageItem[] = [];

  constructor(dataDir: string) {
    this.outputDir = join(dataDir, 'images', spaceDirectory('self:companion'));
    this.recordsPath = join(this.outputDir, 'records.json');
  }

  async init(): Promise<void> {
    await mkdir(this.outputDir, { recursive: true });
    try {
      const raw = await readFile(this.recordsPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.records = parsed;
    } catch {
      this.records = [];
    }
  }

  async list(): Promise<GeneratedImageItem[]> {
    if (this.records.length) return [...this.records].sort((a, b) => b.createdAt - a.createdAt);
    try {
      const files = await readdir(this.outputDir);
      const out: GeneratedImageItem[] = [];
      for (const name of files) {
        if (!/\.(png|jpg|jpeg|webp|gif|svg)$/i.test(name)) continue;
        const p = join(this.outputDir, name);
        const s = await stat(p).catch(() => undefined);
        if (s?.isFile()) {
          out.push({ fileName: name, filePath: p, prompt: '', selfPortrait: false, createdAt: s.mtimeMs, size: s.size });
        }
      }
      return out.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  }

  async generate(options: {
    apiKey: string;
    baseUrl: string;
    model: string;
    prompt: string;
    size?: string;
    resolution?: ImageResolution;
    n?: number;
    nsfwCheck?: boolean;
    officialFallback?: boolean;
    googleSearch?: boolean;
    googleImageSearch?: boolean;
    version?: ImageGptVersion;
    quality?: ImageQuality;
    outputFormat?: ImageOutputFormat;
    outputCompression?: number;
    background?: ImageBackground;
    moderation?: ImageModeration;
    complexity?: ImageComplexity;
    frameCount?: number;
    frameDurationMs?: number;
    svgModel?: string;
    svgReasoningEffort?: ImageSvgReasoningEffort;
    imageUrls?: readonly string[];
    selfPortrait?: boolean;
    personaPhoto?: { filePath: string; mediaType: string; description: string };
    timeoutMs?: number;
    pollIntervalMs?: number;
    maxWaitMs?: number;
    maxImageBytes?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }): Promise<GeneratedImageResult> {
    const fetchImpl = options.fetchImpl ?? fetch;
    const base = (options.baseUrl || 'https://api.apimart.ai').replace(/\/+$/, '');
    const maxWaitMs = Math.max(30_000, options.maxWaitMs ?? 300_000);
    const totalTimeoutSignal = AbortSignal.timeout(maxWaitMs + 30_000);
    const overallSignal = options.signal ? AbortSignal.any([options.signal, totalTimeoutSignal]) : totalTimeoutSignal;

    let finalPrompt = options.prompt.trim();
    const refUrls: string[] = [...(options.imageUrls ?? [])];

    if (options.selfPortrait && options.personaPhoto) {
      if (options.personaPhoto.description) {
        finalPrompt = `${finalPrompt}（保持统一人物外观设定：${options.personaPhoto.description}）`;
      }
      try {
        const refBytes = await readFile(options.personaPhoto.filePath);
        const b64 = refBytes.toString('base64');
        refUrls.unshift(`data:${options.personaPhoto.mediaType || 'image/png'};base64,${b64}`);
      } catch {
        // Ignore unreadable photo ref
      }
    }

    const requestBody = buildImageGenerationRequestBody({
      model: options.model || 'gemini-3.1-flash-image-preview',
      prompt: finalPrompt,
      size: options.size,
      resolution: options.resolution,
      n: options.n,
      nsfwCheck: options.nsfwCheck,
      officialFallback: options.officialFallback,
      googleSearch: options.googleSearch,
      googleImageSearch: options.googleImageSearch,
      version: options.version,
      quality: options.quality,
      outputFormat: options.outputFormat,
      outputCompression: options.outputCompression,
      background: options.background,
      moderation: options.moderation,
      complexity: options.complexity,
      frameCount: options.frameCount,
      frameDurationMs: options.frameDurationMs,
      svgModel: options.svgModel,
      svgReasoningEffort: options.svgReasoningEffort,
      imageUrls: refUrls,
    });

    const reqTimeout = Math.max(10_000, options.timeoutMs ?? 30_000);
    const submitSignal = AbortSignal.any([overallSignal, AbortSignal.timeout(reqTimeout)]);
    const res = await fetchImpl(`${base}/v1/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: submitSignal,
    });

    const json = await res.json().catch(() => undefined) as {
      data?: Array<{ url?: string; b64_json?: string; task_id?: string; status?: string }>;
      error?: { message?: string };
      message?: string;
    } | undefined;
    if (!res.ok) {
      throw new Error(`生图请求失败: ${json?.error?.message || json?.message || `HTTP ${res.status}`}`);
    }

    const entries = Array.isArray(json?.data) ? json.data : [];
    const taskId = entries.find((item) => typeof item?.task_id === 'string' && item.task_id.trim())?.task_id?.trim();

    const payloads: Array<{ bytes: Uint8Array; contentType?: string }> = [];
    const maxBytes = Math.max(1024 * 1024, options.maxImageBytes ?? 25 * 1024 * 1024);

    if (taskId) {
      const pollIntervalMs = Math.max(500, options.pollIntervalMs ?? 4000);
      const deadline = Date.now() + maxWaitMs;
      let taskUrls: string[] | undefined;

      while (Date.now() < deadline) {
        const pollSignal = AbortSignal.any([overallSignal, AbortSignal.timeout(reqTimeout)]);
        const taskRes = await fetchImpl(`${base}/v1/tasks/${encodeURIComponent(taskId)}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${options.apiKey}`,
          },
          signal: pollSignal,
        });
        const taskJson = await taskRes.json().catch(() => undefined) as {
          data?: Record<string, unknown>;
          error?: { message?: string };
          message?: string;
        } & Record<string, unknown> | undefined;
        if (!taskRes.ok) {
          throw new Error(`查询生图任务失败: ${taskJson?.error?.message || taskJson?.message || `HTTP ${taskRes.status}`}`);
        }
        const task = (taskJson?.data && !Array.isArray(taskJson.data) ? taskJson.data : taskJson) as Record<string, unknown> | undefined;
        const status = typeof task?.status === 'string' ? task.status.toLowerCase() : '';

        if (status === 'failed' || status === 'error' || status === 'cancelled') {
          const errObj = task?.error as { message?: string } | undefined;
          throw new Error(`生图任务失败: ${errObj?.message || (typeof task?.message === 'string' ? task.message : status)}`);
        }
        if (status === 'completed' || status === 'succeeded' || status === 'success') {
          taskUrls = task ? extractTaskUrls(task) : [];
          break;
        }
        await abortableSleep(pollIntervalMs, overallSignal);
      }

      if (taskUrls === undefined) {
        throw new Error(`生图任务等待超时 (task_id=${taskId})`);
      }
      if (!taskUrls.length) {
        throw new Error(`生图任务已完成但未返回图片地址 (task_id=${taskId})`);
      }

      for (const imgUrl of taskUrls) {
        const downloaded = await fetchBinaryWithSafety(imgUrl, {
          maxBytes,
          timeoutMs: Math.max(30_000, reqTimeout),
          signal: overallSignal,
          fetchImpl,
        });
        payloads.push({ bytes: downloaded.bytes, contentType: downloaded.contentType });
      }
    } else {
      for (const item of entries) {
        if (item?.b64_json) {
          payloads.push({ bytes: new Uint8Array(Buffer.from(item.b64_json, 'base64')) });
        } else if (item?.url) {
          const downloaded = await fetchBinaryWithSafety(item.url, {
            maxBytes,
            timeoutMs: Math.max(30_000, reqTimeout),
            signal: overallSignal,
            fetchImpl,
          });
          payloads.push({ bytes: downloaded.bytes, contentType: downloaded.contentType });
        }
      }
    }

    if (!payloads.length || !payloads[0]?.bytes.byteLength) {
      throw new Error('生图接口未返回有效图片数据');
    }

    await mkdir(this.outputDir, { recursive: true });
    const now = Date.now();
    const createdItems: GeneratedImageItem[] = [];
    for (let i = 0; i < payloads.length; i++) {
      const { bytes, contentType } = payloads[i]!;
      if (!bytes.byteLength) continue;
      const ext = detectImageExtension(bytes, contentType, options.outputFormat);
      const suffix = payloads.length > 1 ? `-${i + 1}` : '';
      const fileName = `img-${now}${suffix}${ext}`;
      const filePath = join(this.outputDir, fileName);
      await writeFile(filePath, bytes);
      createdItems.push({
        fileName,
        filePath,
        prompt: finalPrompt.slice(0, 500),
        selfPortrait: Boolean(options.selfPortrait),
        createdAt: now + i,
        size: bytes.byteLength,
        model: options.model,
      });
    }

    if (!createdItems.length) {
      throw new Error('生图接口未返回有效图片内容');
    }

    this.records = [...createdItems, ...this.records].slice(0, 100);
    await writeFile(this.recordsPath, JSON.stringify(this.records, null, 2), 'utf8').catch(() => {});
    return {
      ...createdItems[0]!,
      items: createdItems,
      ...(taskId ? { taskId } : {}),
    };
  }
}

export function registerImageTools(runtime: CompanionRuntime, manager: ImageManager, personaPhoto: PersonaPhotoStore): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'image_status',
    description: '查看生图服务当前是否已配置、当前模型和默认参数以及最近生成的图片列表。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async () => {
      const cred = await runtime.credentialStatus();
      const cfg = runtime.state.settings.images;
      return {
        enabled: cfg.enabled,
        configured: cred.apimart,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        size: cfg.size,
        resolution: cfg.resolution,
        outputFormat: cfg.outputFormat,
        recent: (await manager.list()).slice(0, 10),
      };
    },
  });

  tools.register({
    name: 'image_generate',
    description: '用文字生成图片（支持 selfPortrait=true 基于人设形象图画自拍/自画像）；自动按已配置模型与参数请求并在完成后返回，可选立即发送给对方。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '画面描述提示词' },
        selfPortrait: { type: 'boolean', description: '是否参考自己的人设形象图保持同一角色外观' },
        size: { type: 'string', description: '可选覆盖比例或尺寸，如 auto / 1:1 / 16:9 / 3:4' },
        resolution: { type: 'string', enum: ['0.5K', '1K', '2K', '4K'], description: '可选覆盖分辨率档位' },
        quality: { type: 'string', enum: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'], description: '可选覆盖画质（GPT-Image 适用）' },
        outputFormat: { type: 'string', enum: ['png', 'jpeg', 'webp', 'gif', 'svg'], description: '可选覆盖输出格式（GPT-Image 适用）' },
        n: { type: 'integer', minimum: 1, maximum: 4, description: '可选覆盖生成张数（1-4）' },
        send: { type: 'boolean', description: '生成后是否立即发送到当前会话，默认 false' },
        target: { type: 'string', description: '可选：目标会话 (c2c:<id> 或 group:<id>)' },
      },
      required: ['prompt'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (
      args: {
        prompt: string;
        selfPortrait?: boolean;
        size?: string;
        resolution?: ImageResolution;
        quality?: ImageQuality;
        outputFormat?: ImageOutputFormat;
        n?: number;
        send?: boolean;
        target?: string;
      },
      exec: { agent: unknown; signal: AbortSignal },
    ) => {
      runtime.requireWritable();
      const cfg = runtime.state.settings.images;
      const apiKey = await runtime.resolveServiceKey('apimart');
      const photo = personaPhoto.get();
      const generated = await manager.generate({
        apiKey,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        prompt: args.prompt,
        size: args.size ?? cfg.size,
        resolution: args.resolution ?? cfg.resolution,
        n: args.n ?? cfg.n,
        nsfwCheck: cfg.nsfwCheck,
        officialFallback: cfg.officialFallback,
        googleSearch: cfg.googleSearch,
        googleImageSearch: cfg.googleImageSearch,
        version: cfg.version,
        quality: args.quality ?? cfg.quality,
        outputFormat: args.outputFormat ?? cfg.outputFormat,
        outputCompression: cfg.outputCompression,
        background: cfg.background,
        moderation: cfg.moderation,
        complexity: cfg.complexity,
        frameCount: cfg.frameCount,
        frameDurationMs: cfg.frameDurationMs,
        svgModel: cfg.svgModel,
        svgReasoningEffort: cfg.svgReasoningEffort,
        selfPortrait: args.selfPortrait,
        personaPhoto: photo,
        timeoutMs: cfg.timeoutMs,
        pollIntervalMs: cfg.pollIntervalMs,
        maxWaitMs: cfg.maxWaitMs,
        maxImageBytes: cfg.maxImageBytes,
        signal: exec.signal,
      });
      if (args.send) {
        const sent = [];
        for (const item of generated.items) {
          sent.push(
            await runtime.sendFile(exec.agent, item.filePath, args.target, exec.signal, {
              mediaKind: 'image',
              summary: `[发送了自己生成的图片：${args.prompt.trim().slice(0, 200)}]`,
            }),
          );
        }
        return { ok: true, ...generated, sent: sent.length === 1 ? sent[0] : sent };
      }
      return { ok: true, ...generated };
    },
  });
}

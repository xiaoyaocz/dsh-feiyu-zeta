import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { spaceDirectory } from '../core/state.ts';
import { fetchBinaryWithSafety, sniffImageMediaType } from '../qq/downloader.ts';
import type { PersonaPhotoStore } from './persona-photo.ts';

export interface GeneratedImageItem {
  fileName: string;
  filePath: string;
  prompt: string;
  selfPortrait: boolean;
  createdAt: number;
  size: number;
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
        if (!/\.(png|jpg|jpeg|webp)$/i.test(name)) continue;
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
    selfPortrait?: boolean;
    personaPhoto?: { filePath: string; mediaType: string; description: string };
    timeoutMs?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }): Promise<GeneratedImageItem> {
    const fetchImpl = options.fetchImpl ?? fetch;
    const base = (options.baseUrl || 'https://api.apimart.ai').replace(/\/+$/, '');
    const timeoutSignal = AbortSignal.timeout(Math.max(10_000, options.timeoutMs ?? 90_000));
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

    let finalPrompt = options.prompt.trim();
    const body: Record<string, unknown> = {
      model: options.model || 'gemini-3.1-flash-image-preview',
      prompt: finalPrompt,
      size: options.size || '1:1',
      n: 1,
    };

    if (options.selfPortrait && options.personaPhoto) {
      if (options.personaPhoto.description) {
        finalPrompt = `${finalPrompt}（保持统一人物外观设定：${options.personaPhoto.description}）`;
        body.prompt = finalPrompt;
      }
      try {
        const refBytes = await readFile(options.personaPhoto.filePath);
        const b64 = refBytes.toString('base64');
        body.image = `data:${options.personaPhoto.mediaType || 'image/png'};base64,${b64}`;
      } catch {
        // Ignore unreadable photo ref
      }
    }

    const res = await fetchImpl(`${base}/v1/images/generations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });

    const json = await res.json().catch(() => undefined) as {
      data?: Array<{ url?: string; b64_json?: string; task_id?: string }>;
      error?: { message?: string };
    } | undefined;
    if (!res.ok) {
      throw new Error(`生图请求失败: ${json?.error?.message || `HTTP ${res.status}`}`);
    }

    const first = json?.data?.[0];
    let imgBytes: Uint8Array | undefined;
    if (first?.b64_json) {
      imgBytes = new Uint8Array(Buffer.from(first.b64_json, 'base64'));
    } else if (first?.url) {
      const downloaded = await fetchBinaryWithSafety(first.url, {
        maxBytes: 25 * 1024 * 1024,
        timeoutMs: 30_000,
        signal,
        fetchImpl,
      });
      imgBytes = downloaded.bytes;
    }

    if (!imgBytes?.byteLength) {
      throw new Error('生图接口未返回有效图片数据');
    }

    const mime = sniffImageMediaType(imgBytes);
    const ext = mime === 'image/jpeg' ? '.jpg' : mime === 'image/webp' ? '.webp' : mime === 'image/gif' ? '.gif' : '.png';
    const fileName = `img-${Date.now()}${ext}`;
    const filePath = join(this.outputDir, fileName);
    await mkdir(this.outputDir, { recursive: true });
    await writeFile(filePath, imgBytes);

    const record: GeneratedImageItem = {
      fileName,
      filePath,
      prompt: finalPrompt.slice(0, 500),
      selfPortrait: Boolean(options.selfPortrait),
      createdAt: Date.now(),
      size: imgBytes.byteLength,
    };
    this.records = [record, ...this.records].slice(0, 100);
    await writeFile(this.recordsPath, JSON.stringify(this.records, null, 2), 'utf8').catch(() => {});
    return record;
  }
}

export function registerImageTools(runtime: CompanionRuntime, manager: ImageManager, personaPhoto: PersonaPhotoStore): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'image_status',
    description: '查看生图服务当前是否已配置以及最近生成的图片列表。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async () => {
      const cred = await runtime.credentialStatus();
      const cfg = runtime.state.settings.images;
      return {
        configured: cred.apimart,
        model: cfg.model,
        recent: (await manager.list()).slice(0, 10),
      };
    },
  });

  tools.register({
    name: 'image_generate',
    description: '用文字生成一张图片（支持 selfPortrait=true 基于人设形象图画自拍/自画像）；可选立即发送给对方。',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: '画面描述提示词' },
        selfPortrait: { type: 'boolean', description: '是否参考自己的人设形象图保持同一角色外观' },
        size: { type: 'string', description: '比例或尺寸，如 1:1 / 16:9 / 3:4' },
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
      args: { prompt: string; selfPortrait?: boolean; size?: string; send?: boolean; target?: string },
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
        size: args.size,
        selfPortrait: args.selfPortrait,
        personaPhoto: photo,
        timeoutMs: cfg.timeoutMs,
        signal: exec.signal,
      });
      if (args.send) {
        const sent = await runtime.sendFile(exec.agent, generated.filePath, args.target, exec.signal);
        return { ok: true, ...generated, sent };
      }
      return { ok: true, ...generated };
    },
  });
}

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { sniffImageMediaType } from '../qq/downloader.ts';

export interface PersonaPhotoMeta {
  fileName: string;
  mediaType: string;
  description: string;
  updatedAt: number;
  sha256: string;
}

export class PersonaPhotoStore {
  private readonly dir: string;
  private readonly metaPath: string;
  private meta?: PersonaPhotoMeta;

  private constructor(dir: string, meta?: PersonaPhotoMeta) {
    this.dir = dir;
    this.metaPath = join(dir, 'meta.json');
    this.meta = meta;
  }

  static async open(dataDir: string): Promise<PersonaPhotoStore> {
    const dir = join(dataDir, 'persona');
    await mkdir(dir, { recursive: true });
    let meta: PersonaPhotoMeta | undefined;
    try {
      const raw = await readFile(join(dir, 'meta.json'), 'utf8');
      const parsed = JSON.parse(raw) as PersonaPhotoMeta;
      if (parsed?.fileName) meta = parsed;
    } catch {
      meta = undefined;
    }
    return new PersonaPhotoStore(dir, meta);
  }

  get(): { filePath: string; description: string; mediaType: string; updatedAt: number } | undefined {
    if (!this.meta?.fileName) return undefined;
    return {
      filePath: join(this.dir, this.meta.fileName),
      description: this.meta.description || '',
      mediaType: this.meta.mediaType || 'image/png',
      updatedAt: this.meta.updatedAt || 0,
    };
  }

  async setPhoto(bytes: Uint8Array, originalName?: string, description?: string): Promise<PersonaPhotoMeta> {
    const sniffed = sniffImageMediaType(bytes);
    if (!sniffed) throw new Error('形象图只支持 PNG、JPEG、GIF 或 WebP 图片');
    const ext =
      sniffed === 'image/png' ? '.png'
      : sniffed === 'image/jpeg' ? '.jpg'
      : sniffed === 'image/gif' ? '.gif'
      : '.webp';
    const fileName = `portrait${ext}`;
    if (this.meta?.fileName && this.meta.fileName !== fileName) {
      await rm(join(this.dir, this.meta.fileName), { force: true }).catch(() => {});
    }
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, fileName), bytes);
    const next: PersonaPhotoMeta = {
      fileName,
      mediaType: sniffed,
      description: (description ?? this.meta?.description ?? originalName ?? '').trim().slice(0, 600),
      updatedAt: Date.now(),
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    this.meta = next;
    await writeFile(this.metaPath, JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  async updateDescription(description: string): Promise<PersonaPhotoMeta | undefined> {
    if (!this.meta) return undefined;
    this.meta = { ...this.meta, description: description.trim().slice(0, 600), updatedAt: Date.now() };
    await writeFile(this.metaPath, JSON.stringify(this.meta, null, 2), 'utf8');
    return this.meta;
  }

  async remove(): Promise<void> {
    if (this.meta?.fileName) {
      await rm(join(this.dir, this.meta.fileName), { force: true }).catch(() => {});
    }
    await rm(this.metaPath, { force: true }).catch(() => {});
    this.meta = undefined;
  }
}

export function registerPersonaPhotoTool(runtime: CompanionRuntime, store: PersonaPhotoStore): void {
  runtime.personaPhotoProvider = () => {
    const info = store.get();
    return info ? { filePath: info.filePath, description: info.description } : undefined;
  };

  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'persona_photo_get',
    description: '获取自己当前的形象设定参考图路径与外观描述。',
    parameters: {
      type: 'object',
      properties: {},
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: () => {
      const current = store.get();
      if (!current) return { configured: false };
      return {
        configured: true,
        filePath: current.filePath,
        mediaType: current.mediaType,
        description: current.description,
        ext: extname(current.filePath),
      };
    },
  });
}

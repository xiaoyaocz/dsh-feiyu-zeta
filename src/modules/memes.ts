import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import { MemesStore, ensurePackAt, moodNames, openIndexWriter, searchRows, type MemeRow } from '../../vendor/dsh-meme/memes.js';
import { safeArchiveName, unzipBounded, zipStore } from '../../vendor/dsh-meme/zip.js';
import type { CompanionRuntime } from '../core/runtime.ts';
import { sniffImageMediaType } from '../qq/downloader.ts';
import { PLUGIN_ROOT, withinPath } from '../shared/utils.ts';

export interface MemeItem {
  id: string;
  source: 'builtin' | 'shared';
  tag: string;
  fileName: string;
  filePath: string;
  caption: string;
  keywords: string;
}

const VALID_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

function extForMime(mime: string | undefined, fallbackName?: string): string {
  if (mime === 'image/png') return '.png';
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/gif') return '.gif';
  if (mime === 'image/webp') return '.webp';
  const ext = fallbackName ? extname(fallbackName).toLowerCase() : '';
  return VALID_IMAGE_EXTS.has(ext) ? ext : '.png';
}

function sha1Hex(bytes: Uint8Array): string {
  return createHash('sha1').update(bytes).digest('hex');
}

export class MemeManager {
  readonly builtInRoot: string;
  readonly sharedRoot: string;
  private builtInStore?: MemesStore;
  private sharedStore?: MemesStore;

  constructor(dataDir: string) {
    this.builtInRoot = resolve(PLUGIN_ROOT, 'vendor/dsh-meme/memes/dafeiyu-001');
    this.sharedRoot = join(dataDir, 'memes', 'shared');
  }

  async init(): Promise<void> {
    await mkdir(this.sharedRoot, { recursive: true });
    ensurePackAt(this.sharedRoot, {
      id: 'shared',
      name: '大肥鱼表情库',
      description: '跨会话共享的自学与上传表情包',
    });
    try {
      this.builtInStore = new MemesStore(this.builtInRoot);
    } catch {
      this.builtInStore = undefined;
    }
    this.sharedStore = new MemesStore(this.sharedRoot);
  }

  refresh(): void {
    this.builtInStore?.refresh();
    this.sharedStore?.refresh();
  }

  private toItems(rows: MemeRow[], source: 'builtin' | 'shared', root: string): MemeItem[] {
    return rows.map((row) => ({
      id: `${source}:${row.path}`,
      source,
      tag: String(row.tag || 'daily'),
      fileName: String(row.file_name || row.path),
      filePath: resolve(root, row.path),
      caption: String(row.caption || ''),
      keywords: String(row.keywords || ''),
    }));
  }

  list(tag?: string, query?: string): { memes: MemeItem[]; tags: string[] } {
    const builtIn = this.builtInStore ? this.toItems(this.builtInStore.list(tag, query).memes, 'builtin', this.builtInRoot) : [];
    const shared = this.sharedStore ? this.toItems(this.sharedStore.list(tag, query).memes, 'shared', this.sharedRoot) : [];
    const allTags = new Set<string>([
      ...moodNames(),
      ...(this.builtInStore?.list().tags ?? []),
      ...(this.sharedStore?.list().tags ?? []),
    ]);
    return { memes: [...shared, ...builtIn], tags: [...allTags] };
  }

  search(query: string, limit = 8, tag?: string): MemeItem[] {
    const all = this.list(tag).memes;
    if (!query.trim()) return all.slice(0, limit);
    const pseudoRows = all.map((m) => ({
      ...m,
      path: m.id,
      file_name: m.fileName,
    }));
    const res = searchRows(pseudoRows, query, limit);
    const byId = new Map(all.map((m) => [m.id, m]));
    return res.memes.map((r) => byId.get(r.path)).filter((x): x is MemeItem => !!x);
  }

  getById(id: string): MemeItem | undefined {
    const clean = id.trim();
    return this.list().memes.find((m) => m.id === clean || m.fileName === clean || m.id.endsWith(`/${clean}`));
  }

  async addBytes(
    bytes: Uint8Array,
    options: { fileName?: string; tag?: string; caption?: string; keywords?: string },
  ): Promise<MemeItem> {
    const sniffed = sniffImageMediaType(bytes);
    if (!sniffed) throw new Error('表情只支持 PNG、JPEG、GIF 或 WebP 图片');
    const tag = (options.tag || 'daily').trim().replace(/[^\w\-\u4e00-\u9fff]+/g, '') || 'daily';
    const ext = extForMime(sniffed, options.fileName);
    const hash = sha1Hex(bytes);
    const shortHash = hash.slice(0, 10);
    const safeBase = safeArchiveName((options.fileName || `meme-${shortHash}`).replace(/\.[^.]+$/, '')).slice(0, 40) || `meme-${shortHash}`;
    const fileName = `${safeBase}-${shortHash}${ext}`;
    const relPath = `memes/${tag}/${fileName}`;
    const absPath = resolve(this.sharedRoot, relPath);
    if (!withinPath(absPath, this.sharedRoot)) throw new Error('非法表情文件路径');

    await mkdir(resolve(this.sharedRoot, 'memes', tag), { recursive: true });
    await writeFile(absPath, bytes);

    const nowSec = Date.now() / 1000;
    const writer = openIndexWriter(this.sharedRoot);
    try {
      writer
        .prepare(
          `INSERT INTO memes (path, tag, file_name, caption, keywords, mtime, captioned_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(path) DO UPDATE SET tag=excluded.tag, caption=excluded.caption, keywords=excluded.keywords, mtime=excluded.mtime`,
        )
        .run(relPath, tag, fileName, options.caption?.trim() || '', options.keywords?.trim() || '', nowSec, nowSec);
    } finally {
      writer.close();
    }

    this.refresh();
    return {
      id: `shared:${relPath}`,
      source: 'shared',
      tag,
      fileName,
      filePath: absPath,
      caption: options.caption?.trim() || '',
      keywords: options.keywords?.trim() || '',
    };
  }

  async learnFromPath(localPath: string, options: { tag?: string; caption?: string; keywords?: string }): Promise<MemeItem> {
    const bytes = new Uint8Array(await readFile(localPath));
    return this.addBytes(bytes, {
      fileName: localPath.split(/[\\/]/).pop(),
      ...options,
    });
  }

  async updateShared(id: string, patch: { tag?: string; caption?: string; keywords?: string }): Promise<MemeItem | undefined> {
    const item = this.getById(id);
    if (!item || item.source !== 'shared') return undefined;
    const relPath = item.id.slice('shared:'.length);
    const nextTag = patch.tag?.trim() || item.tag;
    const nextCaption = patch.caption !== undefined ? patch.caption.trim() : item.caption;
    const nextKeywords = patch.keywords !== undefined ? patch.keywords.trim() : item.keywords;

    const writer = openIndexWriter(this.sharedRoot);
    try {
      writer
        .prepare('UPDATE memes SET tag = ?, caption = ?, keywords = ?, mtime = ? WHERE path = ?')
        .run(nextTag, nextCaption, nextKeywords, Date.now() / 1000, relPath);
    } finally {
      writer.close();
    }
    this.refresh();
    return this.getById(item.id);
  }

  async removeShared(id: string): Promise<boolean> {
    const item = this.getById(id);
    if (!item || item.source !== 'shared') return false;
    const relPath = item.id.slice('shared:'.length);
    const writer = openIndexWriter(this.sharedRoot);
    try {
      writer.prepare('DELETE FROM memes WHERE path = ?').run(relPath);
    } finally {
      writer.close();
    }
    await rm(item.filePath, { force: true }).catch(() => {});
    this.refresh();
    return true;
  }

  async importZip(zipBytes: Uint8Array, defaultTag = 'daily'): Promise<{ imported: number; skipped: number }> {
    const entries = unzipBounded(zipBytes, {
      maxEntries: 300,
      maxEntryBytes: 8 * 1024 * 1024,
      maxTotalBytes: 64 * 1024 * 1024,
      maxArchiveBytes: 64 * 1024 * 1024,
    });
    let imported = 0;
    let skipped = 0;
    for (const [name, buf] of entries) {
      const ext = extname(name).toLowerCase();
      if (!VALID_IMAGE_EXTS.has(ext) || name.startsWith('__MACOSX')) {
        skipped += 1;
        continue;
      }
      const parts = name.split('/').filter(Boolean);
      const inferredTag = parts.length >= 2 ? parts[parts.length - 2]! : defaultTag;
      try {
        await this.addBytes(buf, {
          fileName: parts[parts.length - 1],
          tag: inferredTag,
          keywords: parts[parts.length - 1]!.replace(/\.[^.]+$/, ''),
        });
        imported += 1;
      } catch {
        skipped += 1;
      }
    }
    return { imported, skipped };
  }

  async exportSharedZip(): Promise<Buffer> {
    const shared = this.list().memes.filter((m) => m.source === 'shared');
    const files: Array<{ name: string; data: Uint8Array }> = [];
    for (const item of shared) {
      try {
        const data = await readFile(item.filePath);
        files.push({
          name: `${safeArchiveName(item.tag)}/${safeArchiveName(item.fileName)}`,
          data,
        });
      } catch {
        // Ignore missing file on disk
      }
    }
    const manifest = Buffer.from(
      JSON.stringify(
        shared.map(({ id, tag, fileName, caption, keywords }) => ({ id, tag, fileName, caption, keywords })),
        null,
        2,
      ),
      'utf8',
    );
    files.push({ name: 'manifest.json', data: manifest });
    return zipStore(files);
  }

  close(): void {
    this.builtInStore?.close();
    this.sharedStore?.close();
  }
}

export function registerMemeTools(runtime: CompanionRuntime, manager: MemeManager): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'meme_search',
    description: '搜索内置或学到的表情包（返回表情 id、标签、配文和本地路径）。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '情绪或画面关键词，如：开心、委屈、震惊、干饭' },
        tag: { type: 'string', description: '可选：按标签过滤' },
        limit: { type: 'number', description: '返回条数，默认 6' },
      },
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: (args: { query?: string; tag?: string; limit?: number }) => {
      const memes = manager.search(args.query || '', Math.max(1, Math.min(20, args.limit ?? 6)), args.tag);
      return {
        memes: memes.map((m) => ({
          id: m.id,
          source: m.source,
          tag: m.tag,
          caption: m.caption,
          keywords: m.keywords,
        })),
      };
    },
  });

  tools.register({
    name: 'meme_send',
    description: '发送一张表情包图片给对方（传 meme_search 返回的 id 或文件名）。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '表情 id 或文件名' },
        target: { type: 'string', description: '可选：目标会话 (c2c:<id> 或 group:<id>)' },
      },
      required: ['id'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { id: string; target?: string }, exec: { agent: unknown; signal: AbortSignal }) => {
      const item = manager.getById(args.id) ?? manager.search(args.id, 1)[0];
      if (!item) throw new Error(`没找到表情包: ${args.id}`);
      const stagingDir = await runtime.directoryFor(exec.agent, 'memes');
      const stagedPath = join(stagingDir, `${Date.now()}-${item.fileName}`);
      await copyFile(item.filePath, stagedPath);
      const sent = await runtime.sendFile(exec.agent, stagedPath, args.target, exec.signal, {
        mediaKind: 'meme',
        summary: `[发送了表情包：${item.caption || item.keywords || item.fileName}]`,
      });
      return { ok: true, id: item.id, caption: item.caption, ...sent };
    },
  });

  tools.register({
    name: 'meme_learn',
    description: '把对方发来的好玩图片收藏到共享表情库，以后跨会话也能用。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '本聊天收到的本地图片路径' },
        tag: { type: 'string', description: '表情标签，如 happy / daily / shocked / sad / cute' },
        caption: { type: 'string', description: '一句话描述表情画面' },
        keywords: { type: 'string', description: '空格分隔的检索关键词' },
      },
      required: ['path'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { path: string; tag?: string; caption?: string; keywords?: string }, exec: { agent: unknown }) => {
      runtime.requireWritable();
      const allowed = runtime.allowedInputFiles(exec.agent);
      if (!runtime.authorityFor(exec.agent)?.administrator && !allowed.includes(args.path)) {
        throw new Error('只能收藏当前对话中收到的图片');
      }
      const learned = await manager.learnFromPath(args.path, {
        tag: args.tag,
        caption: args.caption,
        keywords: args.keywords,
      });
      return { ok: true, meme: learned };
    },
  });

  tools.register({
    name: 'meme_update',
    description: '更新共享表情库中某张自藏表情的标签、说明或关键词。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'shared:... 开头的表情 id' },
        tag: { type: 'string' },
        caption: { type: 'string' },
        keywords: { type: 'string' },
      },
      required: ['id'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { id: string; tag?: string; caption?: string; keywords?: string }) => {
      runtime.requireWritable();
      const updated = await manager.updateShared(args.id, args);
      if (!updated) throw new Error('只能修改共享表情库中自藏的表情');
      return { ok: true, meme: updated };
    },
  });
}

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { spaceDirectory } from '../core/state.ts';
import { isBlockedIp } from '../qq/downloader.ts';

export interface BrowserRunResult {
  url: string;
  mode: 'markdown' | 'content' | 'screenshot';
  markdown?: string;
  content?: string;
  screenshotPath?: string;
}

function validateBrowseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('只支持浏览 http / https 网页');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || isBlockedIp(host, { allowFakeIp: false })) {
    throw new Error(`禁止访问本地或内网地址: ${host}`);
  }
  return parsed.toString();
}

export async function runCloudflareBrowser(options: {
  accountId: string;
  apiToken: string;
  url: string;
  mode: 'markdown' | 'content' | 'screenshot';
  screenshotDir: string;
  waitMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<BrowserRunResult> {
  const safeUrl = validateBrowseUrl(options.url);
  const accountId = options.accountId.trim();
  if (!accountId) throw new Error('尚未配置 Cloudflare Account ID');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(45_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/browser-rendering/${options.mode}`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: safeUrl,
      ...(options.waitMs ? { gotoOptions: { waitUntil: 'networkidle0', timeout: Math.min(30_000, Math.max(1000, options.waitMs)) } } : {}),
      ...(options.mode === 'screenshot' ? { screenshotOptions: { fullPage: false, type: 'png' } } : {}),
    }),
    signal,
  });

  if (options.mode === 'screenshot') {
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Cloudflare 截图失败: HTTP ${res.status} ${errText.slice(0, 200)}`);
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    let imgBytes: Uint8Array;
    if (ct.includes('application/json')) {
      const json = await res.json() as { result?: string; errors?: Array<{ message?: string }> };
      if (!json.result) throw new Error(json.errors?.[0]?.message || '截图返回为空');
      imgBytes = new Uint8Array(Buffer.from(json.result, 'base64'));
    } else {
      imgBytes = new Uint8Array(await res.arrayBuffer());
    }
    await mkdir(options.screenshotDir, { recursive: true });
    const screenshotPath = join(options.screenshotDir, `shot-${Date.now()}.png`);
    await writeFile(screenshotPath, imgBytes);
    return { url: safeUrl, mode: 'screenshot', screenshotPath };
  }

  const json = await res.json().catch(() => undefined) as {
    success?: boolean;
    result?: string;
    errors?: Array<{ message?: string }>;
  } | undefined;
  if (!res.ok || json?.success === false) {
    throw new Error(`Cloudflare 浏览失败: ${json?.errors?.[0]?.message || `HTTP ${res.status}`}`);
  }
  const text = (json?.result || '').slice(0, 16_000);
  return options.mode === 'markdown'
    ? { url: safeUrl, mode: 'markdown', markdown: text }
    : { url: safeUrl, mode: 'content', content: text };
}

export function registerBrowserTools(runtime: CompanionRuntime): void {
  const screenshotDir = join(runtime.dataDir, 'browser', 'screenshots', spaceDirectory('self:companion'));
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'browser_run',
    description: '使用 Cloudflare Browser Rendering 打开并读取动态网页内容（markdown / content / screenshot）。',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '目标网址 (http/https)' },
        mode: { type: 'string', enum: ['markdown', 'content', 'screenshot'], description: '抓取模式，默认 markdown' },
        waitMs: { type: 'number', description: '可选：页面加载等待时间 (ms)' },
      },
      required: ['url'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (
      args: { url: string; mode?: 'markdown' | 'content' | 'screenshot'; waitMs?: number },
      exec: { signal: AbortSignal },
    ) => {
      const cf = runtime.state.settings.browser;
      if (!cf.enabled) throw new Error('Cloudflare 浏览器服务尚未开启');
      const token = await runtime.resolveServiceKey('cloudflare');
      return runCloudflareBrowser({
        accountId: cf.accountId,
        apiToken: token,
        url: args.url,
        mode: args.mode ?? 'markdown',
        screenshotDir,
        waitMs: args.waitMs,
        signal: exec.signal,
      });
    },
  });

  tools.register({
    name: 'browser_close',
    description: '结束当前无状态云端浏览会话（Cloudflare 渲染为单次无状态调用，调用即可确认释放）。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: () => ({ ok: true, closed: true }),
  });
}

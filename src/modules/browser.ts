import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { spaceDirectory } from '../core/state.ts';
import { isBlockedIp } from '../qq/downloader.ts';

export type BrowserBackend = 'cloudflare' | 'playwright' | 'http-fetch';

export interface BrowserRunResult {
  url: string;
  mode: 'markdown' | 'content' | 'screenshot';
  backend?: BrowserBackend;
  warning?: string;
  markdown?: string;
  content?: string;
  screenshotPath?: string;
}

export function validateBrowseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('只支持浏览 http / https 网页');
  }
  const host = parsed.hostname.toLowerCase();
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (
    !bareHost ||
    bareHost === 'localhost' ||
    bareHost.endsWith('.localhost') ||
    bareHost.endsWith('.local') ||
    (isIP(bareHost) !== 0 && isBlockedIp(bareHost, { allowFakeIp: false }))
  ) {
    throw new Error(`禁止访问本地或内网地址: ${bareHost || host}`);
  }
  return parsed.toString();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

export function htmlToReadableMarkdown(html: string): string {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]!.replace(/<[^>]+>/g, '').trim()) : '';

  let body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  body = body.replace(/<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi, (_m, h1, h2, h3, text) => {
    const href = (h1 ?? h2 ?? h3 ?? '').trim();
    const label = decodeHtmlEntities(String(text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    if (!label) return '';
    if (!href || /^javascript:/i.test(href)) return label;
    return `[${label}](${href})`;
  });

  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level, inner) => {
    const hashes = '#'.repeat(Math.min(6, Math.max(1, Number(level))));
    const heading = decodeHtmlEntities(String(inner).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    return heading ? `\n\n${hashes} ${heading}\n\n` : '';
  });

  body = body
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr|blockquote|pre|ul|ol|header|footer|aside|nav)>/gi, '\n\n')
    .replace(/<(p|div|section|article|tr|blockquote|pre|hr)\b[^>]*>/gi, '\n');

  const stripped = decodeHtmlEntities(body.replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const combined = title && !stripped.startsWith(`# ${title}`) ? `# ${title}\n\n${stripped}`.trim() : stripped;
  return combined.slice(0, 16_000);
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        const remaining = maxBytes - total;
        const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
        chunks.push(slice);
        total += slice.byteLength;
        if (value.byteLength >= remaining) break;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  const text = await res.text();
  return Buffer.byteLength(text, 'utf8') > maxBytes ? Buffer.from(text, 'utf8').subarray(0, maxBytes).toString('utf8') : text;
}

export async function fetchPageFallback(options: {
  url: string;
  mode: 'markdown' | 'content';
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  maxBytes?: number;
}): Promise<BrowserRunResult> {
  let currentUrl = validateBrowseUrl(options.url);
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxBytes = Math.max(16 * 1024, options.maxBytes ?? 2 * 1024 * 1024);
  const timeoutSignal = AbortSignal.timeout(30_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  let res: Response | undefined;
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    res = await fetchImpl(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
      },
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      await res.body?.cancel?.().catch(() => {});
      if (!loc) break;
      if (redirects >= 5) throw new Error('网页重定向次数过多');
      currentUrl = validateBrowseUrl(new URL(loc, currentUrl).toString());
      continue;
    }
    break;
  }

  if (!res) throw new Error('未能获取网页响应');
  if (!res.ok) {
    throw new Error(`抓取网页失败: HTTP ${res.status}`);
  }

  const rawBody = await readBoundedText(res, maxBytes);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (options.mode === 'content') {
    return {
      url: currentUrl,
      mode: 'content',
      backend: 'http-fetch',
      content: rawBody.slice(0, 16_000),
    };
  }
  const isHtml = !ct || ct.includes('html') || /^\s*</.test(rawBody);
  const markdown = isHtml ? htmlToReadableMarkdown(rawBody) : rawBody.slice(0, 16_000).trim();
  return {
    url: currentUrl,
    mode: 'markdown',
    backend: 'http-fetch',
    markdown,
  };
}

function findLocalChromiumExecutable(explicitPath?: string): string | undefined {
  const candidates = [
    explicitPath,
    process.env.CHROME_PATH,
    process.env.CHROMIUM_PATH,
    process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : undefined,
    process.platform === 'win32' ? 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe' : undefined,
    process.platform === 'linux' ? '/usr/bin/google-chrome' : undefined,
    process.platform === 'linux' ? '/usr/bin/chromium' : undefined,
    process.platform === 'linux' ? '/usr/bin/chromium-browser' : undefined,
    process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined,
    process.platform === 'darwin' ? '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' : undefined,
  ].filter((p): p is string => Boolean(p && p.trim()));

  return candidates.find((p) => {
    try {
      return existsSync(p);
    } catch {
      return false;
    }
  });
}

export async function runLocalPlaywrightBrowser(options: {
  url: string;
  mode: 'markdown' | 'content' | 'screenshot';
  screenshotDir: string;
  waitMs?: number;
  signal?: AbortSignal;
  executablePath?: string;
}): Promise<BrowserRunResult | undefined> {
  const safeUrl = validateBrowseUrl(options.url);
  const executablePath = findLocalChromiumExecutable(options.executablePath);
  if (!executablePath) return undefined;

  let browser: { close(): Promise<void>; newPage(opts?: { viewport?: { width: number; height: number } }): Promise<any> } | undefined;
  try {
    const pw = await import('playwright-core');
    browser = await pw.chromium.launch({
      executablePath,
      headless: true,
      args: process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox'] : [],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.route('**/*', (route: { request(): { url(): string }; continue(): Promise<void>; abort(): Promise<void> }) => {
      const reqUrl = route.request().url();
      if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl.startsWith('about:')) {
        return route.continue();
      }
      try {
        validateBrowseUrl(reqUrl);
        return route.continue();
      } catch {
        return route.abort();
      }
    });

    const timeout = Math.min(30_000, Math.max(5_000, options.waitMs ?? 15_000));
    await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout });
    if (options.waitMs && options.waitMs > 0) {
      await page.waitForTimeout(Math.min(5_000, options.waitMs));
    }
    const finalUrl = validateBrowseUrl(page.url() || safeUrl);

    if (options.mode === 'screenshot') {
      await mkdir(options.screenshotDir, { recursive: true });
      const screenshotPath = join(options.screenshotDir, `shot-${Date.now()}.png`);
      await page.screenshot({ path: screenshotPath, fullPage: false, type: 'png' });
      return { url: finalUrl, mode: 'screenshot', backend: 'playwright', screenshotPath };
    }

    const html = String(await page.content());
    if (options.mode === 'content') {
      return { url: finalUrl, mode: 'content', backend: 'playwright', content: html.slice(0, 16_000) };
    }
    return { url: finalUrl, mode: 'markdown', backend: 'playwright', markdown: htmlToReadableMarkdown(html) };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('禁止访问本地或内网地址')) {
      throw err;
    }
    return undefined;
  } finally {
    await browser?.close().catch(() => {});
  }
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
    return { url: safeUrl, mode: 'screenshot', backend: 'cloudflare', screenshotPath };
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
    ? { url: safeUrl, mode: 'markdown', backend: 'cloudflare', markdown: text }
    : { url: safeUrl, mode: 'content', backend: 'cloudflare', content: text };
}

export async function executeBrowserRun(options: {
  accountId?: string;
  apiToken?: string;
  url: string;
  mode: 'markdown' | 'content' | 'screenshot';
  screenshotDir: string;
  waitMs?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  localBrowserImpl?: typeof runLocalPlaywrightBrowser;
}): Promise<BrowserRunResult> {
  validateBrowseUrl(options.url);

  const accountId = options.accountId?.trim() || '';
  const apiToken = options.apiToken?.trim() || '';
  let cfError: string | undefined;

  if (accountId && apiToken) {
    try {
      return await runCloudflareBrowser({
        accountId,
        apiToken,
        url: options.url,
        mode: options.mode,
        screenshotDir: options.screenshotDir,
        waitMs: options.waitMs,
        signal: options.signal,
        fetchImpl: options.fetchImpl,
      });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('禁止访问本地或内网地址')) {
        throw err;
      }
      cfError = err instanceof Error ? err.message : String(err);
    }
  }

  const localRes = await (options.localBrowserImpl ?? runLocalPlaywrightBrowser)({
    url: options.url,
    mode: options.mode,
    screenshotDir: options.screenshotDir,
    waitMs: options.waitMs,
    signal: options.signal,
  });
  if (localRes) {
    return cfError
      ? { ...localRes, warning: `Cloudflare 浏览器渲染失败（${cfError}），已自动降级为本地浏览器抓取` }
      : localRes;
  }

  if (options.mode === 'screenshot') {
    if (cfError) throw new Error(cfError);
    throw new Error(
      '未配置 Cloudflare Browser Rendering（Account ID 与 API Token），且本机未检测到可用 Chromium/Chrome 浏览器，暂无法网页截图；请改用 mode="markdown" 读取网页文本，或在大肥鱼「生图与网页」面板中配置 Cloudflare。',
    );
  }

  const httpRes = await fetchPageFallback({
    url: options.url,
    mode: options.mode,
    signal: options.signal,
    fetchImpl: options.fetchImpl,
  });
  return cfError
    ? { ...httpRes, warning: `Cloudflare 浏览器渲染失败（${cfError}），已自动降级为直接网页抓取` }
    : httpRes;
}

export function registerBrowserTools(runtime: CompanionRuntime): void {
  const screenshotDir = join(runtime.dataDir, 'browser', 'screenshots', spaceDirectory('self:companion'));
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'browser_run',
    description: '打开并读取网页内容（markdown / content / screenshot）；已配置 Cloudflare Browser Rendering 时优先云端渲染，否则自动降级到本地无头浏览器或直接网页抓取。',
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
      const token = await runtime.resolveServiceKey('cloudflare').catch(() => undefined);
      return executeBrowserRun({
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
    description: '结束当前无状态云端浏览会话（单次无状态调用，调用即可确认释放）。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: () => ({ ok: true, closed: true }),
  });
}

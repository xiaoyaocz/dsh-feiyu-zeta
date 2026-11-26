import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { executeBrowserRun, htmlToReadableMarkdown, registerBrowserTools } from './browser.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createFakeStorageDomain() {
  const data = new Map<string, Map<string, unknown>>();
  return {
    async open(spec: { tables: Record<string, unknown> }) {
      for (const name of Object.keys(spec.tables)) {
        if (!data.has(name)) data.set(name, new Map());
      }
      return {
        table(name: string) {
          const tbl = data.get(name)!;
          return {
            get: (k: string) => tbl.get(k),
            put: async (k: string, v: unknown) => { tbl.set(k, structuredClone(v)); },
            update: async (k: string, fn: (cur: unknown) => unknown) => {
              const next = structuredClone(fn(tbl.get(k)));
              tbl.set(k, next);
              return next;
            },
            entries: () => tbl.entries(),
            keys: () => tbl.keys(),
            delete: async (k: string) => { tbl.delete(k); },
          };
        },
        close: async () => {},
      };
    },
  };
}

describe('modules/browser', () => {
  it('converts HTML cleanly to markdown and falls back to http-fetch without Cloudflare', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-browser-'));
    tempDirs.push(dir);

    const html = [
      '<html><head><title>测试页面</title><style>body{color:red}</style><script>alert(1)</script></head>',
      '<body><h1>主标题</h1><p>第一段内容 <a href="https://example.com/a">查看详情</a></p>',
      '<ul><li>条目一</li><li>条目二</li></ul></body></html>',
    ].join('');

    const md = htmlToReadableMarkdown(html);
    expect(md).toContain('# 测试页面');
    expect(md).toContain('# 主标题');
    expect(md).toContain('[查看详情](https://example.com/a)');
    expect(md).toContain('- 条目一');
    expect(md).not.toContain('alert(1)');
    expect(md).not.toContain('color:red');

    const res = await executeBrowserRun({
      url: 'https://example.com/post',
      mode: 'markdown',
      screenshotDir: dir,
      localBrowserImpl: async () => undefined,
      fetchImpl: async () =>
        new Response(html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    });
    expect(res.backend).toBe('http-fetch');
    expect(res.markdown).toContain('第一段内容');

    const rawRes = await executeBrowserRun({
      url: 'https://example.com/post',
      mode: 'content',
      screenshotDir: dir,
      localBrowserImpl: async () => undefined,
      fetchImpl: async () =>
        new Response(html, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    });
    expect(rawRes.backend).toBe('http-fetch');
    expect(rawRes.content).toContain('<title>测试页面</title>');
  });

  it('prefers Cloudflare when configured and falls back cleanly with warning on Cloudflare error', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-browser-cf-'));
    tempDirs.push(dir);

    const cfRes = await executeBrowserRun({
      accountId: 'acc-123',
      apiToken: 'tok-xyz',
      url: 'https://example.com/cf',
      mode: 'markdown',
      screenshotDir: dir,
      localBrowserImpl: async () => undefined,
      fetchImpl: async (input) => {
        expect(String(input)).toContain('/accounts/acc-123/browser-rendering/markdown');
        return new Response(JSON.stringify({ success: true, result: '# CF Rendered' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    expect(cfRes.backend).toBe('cloudflare');
    expect(cfRes.markdown).toBe('# CF Rendered');

    const degradedRes = await executeBrowserRun({
      accountId: 'acc-123',
      apiToken: 'tok-xyz',
      url: 'https://example.com/fallback',
      mode: 'markdown',
      screenshotDir: dir,
      localBrowserImpl: async () => undefined,
      fetchImpl: async (input) => {
        if (String(input).includes('api.cloudflare.com')) {
          return new Response(JSON.stringify({ success: false, errors: [{ message: 'quota exceeded' }] }), {
            status: 429,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response('<html><body><p>本地抓取成功</p></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    });
    expect(degradedRes.backend).toBe('http-fetch');
    expect(degradedRes.markdown).toContain('本地抓取成功');
    expect(degradedRes.warning).toContain('quota exceeded');
  });

  it('blocks localhost, private IPs, and redirects to internal addresses (SSRF protection)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-browser-ssrf-'));
    tempDirs.push(dir);

    await expect(
      executeBrowserRun({ url: 'http://127.0.0.1:8080/admin', mode: 'markdown', screenshotDir: dir }),
    ).rejects.toThrow('禁止访问本地或内网地址');

    await expect(
      executeBrowserRun({ url: 'http://localhost/secret', mode: 'markdown', screenshotDir: dir }),
    ).rejects.toThrow('禁止访问本地或内网地址');

    await expect(
      executeBrowserRun({
        url: 'https://example.com/redirect',
        mode: 'markdown',
        screenshotDir: dir,
        localBrowserImpl: async () => undefined,
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: { location: 'http://127.0.0.1/internal' },
          }),
      }),
    ).rejects.toThrow('禁止访问本地或内网地址');
  });

  it('provides actionable message for screenshot without Cloudflare/Chromium and allows browser_run even if legacy browser.enabled is false', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-browser-tool-'));
    tempDirs.push(dir);

    await expect(
      executeBrowserRun({
        url: 'https://example.com',
        mode: 'screenshot',
        screenshotDir: dir,
        localBrowserImpl: async () => undefined,
      }),
    ).rejects.toThrow(/mode="markdown"/);

    const registered = new Map<string, { execute: (args: any, exec: any) => Promise<any> }>();
    const ctx = {
      storageDomain: createFakeStorageDomain(),
      tools: {
        register(def: { name: string; execute: (args: any, exec: any) => Promise<any> }) {
          registered.set(def.name, def);
        },
        guard() { return () => {}; },
      },
      get(name: string) {
        if (name === 'tools') return this.tools;
        return undefined;
      },
      on() { return () => {}; },
    } as never;

    const state = await CompanionState.open(ctx);
    await state.patchSettings({ browser: { enabled: false, accountId: '' } });
    const memory = new MemoryEngine(join(dir, 'memory.db'));
    const runtime = new CompanionRuntime(ctx, state, memory, 'app-b1', dir);
    runtime.configureQQ(ConfigSchema({}));
    registerBrowserTools(runtime);

    // Must not throw "Cloudflare 浏览器服务尚未开启" — delegates to SSRF-validated executeBrowserRun
    await expect(
      registered.get('browser_run')!.execute({ url: 'http://127.0.0.1', mode: 'markdown' }, { signal: new AbortController().signal }),
    ).rejects.toThrow('禁止访问本地或内网地址');

    memory.close();
  });
});

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';

export interface DeploymentRecord {
  id: string;
  title: string;
  url: string;
  scriptName?: string;
  createdAt: number;
  expiresAt: number;
}

export class DeploymentManager {
  private readonly storePath: string;
  private records: DeploymentRecord[] = [];

  constructor(private readonly dataDir: string) {
    this.storePath = join(dataDir, 'deployments.json');
  }

  async init(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await readFile(this.storePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.records = parsed;
    } catch {
      this.records = [];
    }
  }

  list(): DeploymentRecord[] {
    const now = Date.now();
    this.records = this.records.filter((r) => r.expiresAt > now);
    return [...this.records].sort((a, b) => b.createdAt - a.createdAt);
  }

  private async save(): Promise<void> {
    await writeFile(this.storePath, JSON.stringify(this.records, null, 2), 'utf8');
  }

  async deployPage(options: {
    accountId: string;
    apiToken: string;
    subdomain: string;
    prefix: string;
    title: string;
    html: string;
    ttlMinutes: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }): Promise<DeploymentRecord> {
    const accountId = options.accountId.trim();
    const subdomain = options.subdomain.trim();
    if (!accountId || !subdomain) {
      throw new Error('部署临时网页需要配置 Cloudflare Account ID 和 Workers 子域名 (workersSubdomain)');
    }
    const fetchImpl = options.fetchImpl ?? fetch;
    const id = randomUUID().slice(0, 8);
    const cleanPrefix = (options.prefix || 'zeta-tmp-').replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    const scriptName = `${cleanPrefix}${id}`;

    const workerSource = [
      'export default {',
      '  async fetch() {',
      `    return new Response(${JSON.stringify(options.html)}, {`,
      '      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }',
      '    });',
      '  }',
      '};',
    ].join('\n');

    const form = new FormData();
    form.set(
      'metadata',
      new Blob([JSON.stringify({ main_module: 'worker.mjs', compatibility_date: '2025-01-01' })], { type: 'application/json' }),
    );
    form.set('worker.mjs', new Blob([workerSource], { type: 'application/javascript+module' }), 'worker.mjs');

    const timeoutSignal = AbortSignal.timeout(30_000);
    const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
    const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(scriptName)}`;

    const putRes = await fetchImpl(base, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${options.apiToken}` },
      body: form,
      signal,
    });
    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(`上传 Workers 失败: HTTP ${putRes.status} ${errText.slice(0, 200)}`);
    }

    await fetchImpl(`${base}/subdomain`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ enabled: true }),
      signal,
    }).catch(() => {});

    const ttl = Math.min(10080, Math.max(5, options.ttlMinutes || 1440));
    const rec: DeploymentRecord = {
      id,
      title: options.title.trim().slice(0, 80) || scriptName,
      url: `https://${scriptName}.${subdomain}.workers.dev`,
      scriptName,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttl * 60_000,
    };
    this.records = [rec, ...this.records.filter((r) => r.expiresAt > Date.now())].slice(0, 50);
    await this.save();
    return rec;
  }

  async deleteDeployment(options: {
    id: string;
    accountId: string;
    apiToken?: string;
    fetchImpl?: typeof fetch;
  }): Promise<boolean> {
    const idx = this.records.findIndex((r) => r.id === options.id);
    if (idx < 0) return false;
    const [removed] = this.records.splice(idx, 1);
    await this.save();

    if (removed?.scriptName && options.accountId.trim() && options.apiToken?.trim()) {
      const fetchImpl = options.fetchImpl ?? fetch;
      await fetchImpl(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(options.accountId.trim())}/workers/scripts/${encodeURIComponent(removed.scriptName)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${options.apiToken}` },
        },
      ).catch(() => {});
    }
    return true;
  }

  async purgeExpired(accountId: string, apiToken?: string): Promise<number> {
    const now = Date.now();
    const expired = this.records.filter((r) => r.expiresAt <= now);
    for (const item of expired) {
      await this.deleteDeployment({ id: item.id, accountId, apiToken });
    }
    return expired.length;
  }

  async clearLocal(): Promise<void> {
    this.records = [];
    await rm(this.storePath, { force: true }).catch(() => {});
  }
}

export function registerDeploymentTools(runtime: CompanionRuntime, manager: DeploymentManager): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'deploy_status',
    description: '查看当前有效的临时网页部署列表与 Cloudflare 部署配置状态。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async () => {
      const dep = runtime.state.settings.deployments;
      const br = runtime.state.settings.browser;
      const cred = await runtime.credentialStatus();
      return {
        enabled: dep.enabled || (cred.cloudflare && Boolean(br.accountId.trim() && dep.workersSubdomain.trim())),
        configured: cred.cloudflare && Boolean(br.accountId.trim() && dep.workersSubdomain.trim()),
        deployments: manager.list(),
      };
    },
  });

  tools.register({
    name: 'deploy_page',
    description: '将一段完整 HTML 页面临时发布到可公开访问的短链接，方便直接发给对方点开预览。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '页面标题' },
        html: { type: 'string', description: '完整 HTML 文档文本' },
        ttlMinutes: { type: 'number', description: '保留分钟数，默认取配置值' },
      },
      required: ['html'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { title?: string; html: string; ttlMinutes?: number }, exec: { signal: AbortSignal }) => {
      runtime.requireWritable();
      const dep = runtime.state.settings.deployments;
      const br = runtime.state.settings.browser;
      if (!br.accountId.trim() || !dep.workersSubdomain.trim()) {
        throw new Error('部署临时网页需要配置 Cloudflare Account ID 和 Workers 子域名 (workersSubdomain)');
      }
      const token = await runtime.resolveServiceKey('cloudflare');
      return manager.deployPage({
        accountId: br.accountId,
        apiToken: token,
        subdomain: dep.workersSubdomain,
        prefix: dep.deployPrefix,
        title: args.title || '临时展示页',
        html: args.html,
        ttlMinutes: args.ttlMinutes ?? dep.defaultTtlMinutes,
        signal: exec.signal,
      });
    },
  });

  tools.register({
    name: 'deploy_delete',
    description: '下线并删除指定 ID 的临时网页部署。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string' },
      },
      required: ['id'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { id: string }) => {
      runtime.requireWritable();
      const br = runtime.state.settings.browser;
      const token = await runtime.resolveServiceKey('cloudflare').catch(() => undefined);
      const removed = await manager.deleteDeployment({
        id: args.id,
        accountId: br.accountId,
        apiToken: token,
      });
      return { ok: removed };
    },
  });
}

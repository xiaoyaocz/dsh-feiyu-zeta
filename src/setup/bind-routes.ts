import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import {
  BIND_CONFIG_PATH,
  BIND_MANUAL_PATH,
  BIND_RECONNECT_PATH,
  BIND_REFRESH_PATH,
  BIND_STATE_PATH,
  BIND_UNBIND_PATH,
  type QQConnectionStatus,
} from '../shared/bind-protocol.ts';
import { ownerRoutes, type Routes } from '../shared/host-routes.ts';
import type { BindingService } from './binding-service.ts';
import { redactPluginConfig } from './presenters.ts';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
    total += buf.byteLength;
    if (total > maxBytes) throw new Error('请求体过大');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

export function registerBindRoutes(options: {
  ctx: Context;
  server: Routes;
  bindingService: BindingService;
  getConfig: () => ImQQBotConfig;
  onReconnect?: () => Promise<QQConnectionStatus>;
}): () => void {
  const routes = ownerRoutes(options.ctx, options.server);
  const disposers: Array<() => void> = [];

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_STATE_PATH,
      handler: (req, res) => {
        if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method Not Allowed' });
        sendJson(res, 200, options.bindingService.getState());
      },
    }),
  );

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_REFRESH_PATH,
      handler: (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        sendJson(res, 200, options.bindingService.refreshQr());
      },
    }),
  );

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_MANUAL_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        try {
          const body = await readJsonBody(req);
          const appId = typeof body.appId === 'string' ? body.appId : '';
          const appSecret = typeof body.appSecret === 'string' ? body.appSecret : '';
          const next = await options.bindingService.manualBind(appId, appSecret);
          sendJson(res, next.phase === 'failed' ? 400 : 200, next);
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : '参数无效' });
        }
      },
    }),
  );

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_UNBIND_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        const next = await options.bindingService.unbind();
        sendJson(res, 200, next);
      },
    }),
  );

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_RECONNECT_PATH,
      handler: async (req, res) => {
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
        try {
          const connection = options.onReconnect ? await options.onReconnect() : undefined;
          const state = options.bindingService.getState();
          sendJson(res, 200, state.phase === 'bound' && connection ? { ...state, connection } : state);
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : '重连失败' });
        }
      },
    }),
  );

  disposers.push(
    routes.register({
      kind: 'exact',
      path: BIND_CONFIG_PATH,
      handler: async (req, res) => {
        if (req.method === 'GET') {
          return sendJson(res, 200, redactPluginConfig(options.getConfig()));
        }
        if (req.method === 'PATCH' || req.method === 'POST' || req.method === 'PUT') {
          try {
            const body = await readJsonBody(req);
            const saved = await options.bindingService.applyConfigPatch(body as Partial<ImQQBotConfig>);
            return sendJson(res, 200, { ok: true, persisted: saved, config: redactPluginConfig(options.getConfig()) });
          } catch (err) {
            return sendJson(res, 400, { error: err instanceof Error ? err.message : '配置更新失败' });
          }
        }
        return sendJson(res, 405, { error: 'Method Not Allowed' });
      },
    }),
  );

  return () => {
    for (const dispose of disposers) dispose();
  };
}

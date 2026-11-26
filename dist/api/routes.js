import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { removeSessionFiles } from "../modules/backup-sessions.js";
import { BUILTIN_VOICE_OPTIONS, synthesizeSpeechToFile } from "../modules/speech.js";
import { IMAGE_MODEL_SPECS } from "../shared/image-models.js";
import { ownerRoutes } from "../shared/host-routes.js";
import { COMPANION_API_PATH } from "../shared/http-paths.js";
import { applySettingsPatch } from "../shared/settings-patch.js";
import { PLUGIN_ROOT, withinPath } from "../shared/utils.js";
const MIME_BY_EXT = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.svg': 'image/svg+xml',
};
function formatMemoryStats(stats) {
    return {
        people: stats.peopleCount,
        memories: stats.memoryCount,
        episodes: stats.episodeCount,
        handovers: stats.handoverCount ?? 0,
        ...stats,
    };
}
function sendJson(res, status, body) {
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
    });
    res.end(JSON.stringify(body));
}
function sendBinary(res, status, contentType, data, fileName) {
    res.writeHead(status, {
        'content-type': contentType,
        'content-length': String(data.byteLength),
        'cache-control': 'no-store',
        ...(fileName ? { 'content-disposition': `attachment; filename="${encodeURIComponent(fileName)}"` } : {}),
    });
    res.end(Buffer.from(data));
}
async function readJsonBody(req, maxBytes = 64 * 1024 * 1024) {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
        total += buf.byteLength;
        if (total > maxBytes)
            throw new Error('请求内容超过最大限制');
        chunks.push(buf);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw)
        return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
}
function fromBase64(raw) {
    const stripped = raw.includes(',') && raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
    return new Uint8Array(Buffer.from(stripped, 'base64'));
}
export function registerCompanionApiRoutes(deps) {
    const routes = ownerRoutes(deps.ctx, deps.server);
    const safeMediaRoots = () => [
        join(deps.runtime.dataDir, 'persona'),
        join(deps.runtime.dataDir, 'memes', 'shared'),
        join(deps.runtime.dataDir, 'images'),
        join(deps.runtime.dataDir, 'speech'),
        join(deps.runtime.dataDir, 'browser'),
        join(deps.runtime.dataDir, 'qq-media'),
        resolve(PLUGIN_ROOT, 'vendor/dsh-meme/memes'),
    ].map((r) => {
        try {
            return realpathSync(r);
        }
        catch {
            return resolve(r);
        }
    });
    const handlePrefix = async (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const fullPath = reqUrl.pathname;
        if (!fullPath.startsWith(COMPANION_API_PATH)) {
            return sendJson(res, 404, { error: 'Not Found' });
        }
        const subPath = fullPath.slice(COMPANION_API_PATH.length) || '/';
        const method = (req.method || 'GET').toUpperCase();
        try {
            // ── State & Identity ──
            if (subPath === '/state' && method === 'GET') {
                const credentials = await deps.runtime.credentialStatus();
                const manager = deps.runtime.gateway?.manager;
                const models = manager ? await manager.listAvailableModels().catch(() => []) : [];
                const defaultModel = manager ? await manager.modelResolver.resolveDefaultRoute().catch(() => undefined) : undefined;
                const presets = manager ? await manager.listPresets().catch(() => []) : [];
                const photo = deps.personaPhoto.get();
                const rawConversations = deps.runtime.state.conversations(deps.runtime.appId);
                const handovers = deps.runtime.memory.listHandovers(50);
                const handoverByKey = new Map(handovers.map((h) => [h.conversationKey, h]));
                const conversations = rawConversations.map((c) => {
                    const st = manager?.getStatus(c.scope, c.peerId);
                    const usage = manager?.getTokenUsage(c.scope, c.peerId);
                    const ho = handoverByKey.get(c.key);
                    return {
                        ...c,
                        activeSession: st?.active ?? false,
                        messageCount: st?.messageCount ?? 0,
                        tokenCount: (usage?.input ?? 0) + (usage?.output ?? 0),
                        lastRotatedAt: ho?.rotatedAt,
                        handoverSummary: ho?.summary,
                    };
                });
                const qqCfg = deps.getQqConfig?.();
                const knownMap = new Map();
                for (const p of deps.runtime.memory.listPeople()) {
                    for (const id of p.identities ?? []) {
                        if (!id.openId || knownMap.has(id.openId))
                            continue;
                        knownMap.set(id.openId, {
                            openId: id.openId,
                            label: `${p.displayName} (${id.scope === 'c2c' ? '私聊' : '群聊'} · ${id.openId.slice(0, 8)}...)`,
                            source: 'person',
                        });
                    }
                }
                for (const conv of conversations) {
                    if (conv.scope === 'c2c' && conv.peerId && !knownMap.has(conv.peerId)) {
                        knownMap.set(conv.peerId, {
                            openId: conv.peerId,
                            label: `${conv.alias || conv.title || conv.peerId} (${conv.peerId.slice(0, 8)}...)`,
                            source: 'c2c',
                        });
                    }
                }
                for (const allowId of qqCfg?.access?.c2cAllow ?? []) {
                    if (allowId && allowId !== '*' && !knownMap.has(allowId)) {
                        knownMap.set(allowId, {
                            openId: allowId,
                            label: `私聊白名单 (${allowId.slice(0, 8)}...)`,
                            source: 'allowlist',
                        });
                    }
                }
                return sendJson(res, 200, {
                    identity: deps.runtime.state.identity,
                    settings: deps.runtime.state.settings,
                    life: deps.life.status(),
                    speech: deps.runtime.state.speech,
                    voices: BUILTIN_VOICE_OPTIONS,
                    imageModels: IMAGE_MODEL_SPECS,
                    credentials,
                    personaPhoto: photo
                        ? { configured: true, filePath: photo.filePath, description: photo.description, updatedAt: photo.updatedAt }
                        : { configured: false },
                    conversations,
                    handovers,
                    contactCandidates: deps.runtime.listContactCandidates(),
                    knownUsers: [...knownMap.values()],
                    memoryStats: formatMemoryStats(deps.runtime.memory.stats()),
                    models,
                    defaultModel,
                    presets,
                    qqConnection: deps.getQqConnection?.(),
                    services: {
                        cloudflareAccountId: deps.runtime.state.settings.browser.accountId,
                        cloudflareWorkersSubdomain: deps.runtime.state.settings.deployments.workersSubdomain,
                        apimartBaseUrl: deps.runtime.state.settings.images.baseUrl,
                    },
                });
            }
            if (subPath === '/identity' && (method === 'PUT' || method === 'PATCH')) {
                const body = await readJsonBody(req);
                await deps.runtime.state.updateIdentity({
                    expected_revision: typeof body.expectedRevision === 'number'
                        ? body.expectedRevision
                        : deps.runtime.state.identity.revision,
                    reason: typeof body.reason === 'string' && body.reason.trim()
                        ? body.reason.trim()
                        : '管理后台编辑人设',
                    name: typeof body.name === 'string' ? body.name : undefined,
                    persona: typeof body.persona === 'string' ? body.persona : undefined,
                    speakingStyle: typeof body.speakingStyle === 'string' ? body.speakingStyle : undefined,
                    habits: Array.isArray(body.habits) ? body.habits.filter((h) => typeof h === 'string') : undefined,
                    mood: typeof body.mood === 'string' ? body.mood : undefined,
                    currentFocus: typeof body.currentFocus === 'string' ? body.currentFocus : undefined,
                }, { sourceSessionId: 'owner-ui' });
                return sendJson(res, 200, { ok: true, identity: deps.runtime.state.identity });
            }
            if (subPath === '/identity/reset' && method === 'POST') {
                const body = await readJsonBody(req);
                await deps.runtime.state.resetIdentity(typeof body.expectedRevision === 'number' ? body.expectedRevision : undefined);
                return sendJson(res, 200, { ok: true, identity: deps.runtime.state.identity });
            }
            // ── Persona Photo ──
            if (subPath === '/persona-photo' && method === 'GET') {
                const photo = deps.personaPhoto.get();
                if (!photo)
                    return sendJson(res, 200, { configured: false });
                const bytes = await readFile(photo.filePath).catch(() => undefined);
                return sendJson(res, 200, {
                    configured: true,
                    description: photo.description,
                    mediaType: photo.mediaType,
                    updatedAt: photo.updatedAt,
                    dataUrl: bytes ? `data:${photo.mediaType};base64,${Buffer.from(bytes).toString('base64')}` : undefined,
                });
            }
            if (subPath === '/persona-photo' && method === 'POST') {
                const body = await readJsonBody(req);
                if (typeof body.dataBase64 === 'string' && body.dataBase64.trim()) {
                    const meta = await deps.personaPhoto.setPhoto(fromBase64(body.dataBase64), typeof body.fileName === 'string' ? body.fileName : undefined, typeof body.description === 'string' ? body.description : undefined);
                    return sendJson(res, 200, { ok: true, meta });
                }
                if (typeof body.description === 'string') {
                    const meta = await deps.personaPhoto.updateDescription(body.description);
                    return sendJson(res, 200, { ok: Boolean(meta), meta });
                }
                return sendJson(res, 400, { error: '请提供图片内容或描述' });
            }
            if (subPath === '/persona-photo' && method === 'DELETE') {
                await deps.personaPhoto.remove();
                return sendJson(res, 200, { ok: true });
            }
            // ── Settings & Credentials ──
            if (subPath === '/settings' && (method === 'PATCH' || method === 'PUT' || method === 'POST')) {
                const body = await readJsonBody(req);
                const expectedRevision = typeof body.expectedRevision === 'number' ? body.expectedRevision : undefined;
                const patch = body.patch && typeof body.patch === 'object' ? body.patch : body;
                const next = applySettingsPatch(deps.runtime.state.settings, patch);
                await deps.runtime.state.setSettings(next, {
                    expectedIdentityRevision: expectedRevision,
                    reason: '管理后台修改设置',
                });
                await deps.onSettingsChanged?.();
                return sendJson(res, 200, { ok: true, settings: deps.runtime.state.settings, identity: deps.runtime.state.identity });
            }
            if (subPath === '/credential' && method === 'POST') {
                const body = await readJsonBody(req);
                const provider = body.provider;
                if (provider !== 'mimo' && provider !== 'minimax' && provider !== 'cloudflare' && provider !== 'apimart') {
                    return sendJson(res, 400, { error: '不支持的服务商标识' });
                }
                const value = body.value === null || body.value === '' ? null : typeof body.value === 'string' ? body.value : undefined;
                if (value === undefined)
                    return sendJson(res, 400, { error: '密钥值无效' });
                await deps.runtime.setCredential(provider, value);
                if (provider === 'cloudflare' && value) {
                    const cur = deps.runtime.state.settings;
                    const patch = {};
                    if (!cur.browser.enabled) {
                        patch.browser = { enabled: true };
                    }
                    if (cur.browser.accountId.trim() && cur.deployments.workersSubdomain.trim() && !cur.deployments.enabled) {
                        patch.deployments = { enabled: true };
                    }
                    if (Object.keys(patch).length > 0) {
                        const next = applySettingsPatch(cur, patch);
                        await deps.runtime.state.setSettings(next, { reason: '保存 Cloudflare Token 时自动启用' }).catch(() => { });
                    }
                }
                return sendJson(res, 200, { ok: true, credentials: await deps.runtime.credentialStatus() });
            }
            if (subPath === '/services/status' && method === 'GET') {
                return sendJson(res, 200, {
                    credentials: await deps.runtime.credentialStatus(),
                    settings: {
                        browser: deps.runtime.state.settings.browser,
                        images: deps.runtime.state.settings.images,
                        deployments: deps.runtime.state.settings.deployments,
                    },
                });
            }
            // ── People & Memory ──
            if (subPath === '/people' && method === 'GET') {
                const query = reqUrl.searchParams.get('query') || undefined;
                return sendJson(res, 200, { people: deps.runtime.memory.listPeople(query) });
            }
            if (subPath === '/people/merge' && method === 'POST') {
                const body = await readJsonBody(req);
                const targetId = typeof body.targetId === 'string' ? body.targetId : '';
                const sourceId = typeof body.sourceId === 'string' ? body.sourceId : '';
                if (!targetId || !sourceId)
                    return sendJson(res, 400, { error: '需要 targetId 与 sourceId' });
                const merged = deps.runtime.memory.linkPeople(targetId, sourceId);
                return sendJson(res, 200, { ok: true, person: merged });
            }
            if (subPath.startsWith('/people/') && method === 'PATCH') {
                const personId = decodeURIComponent(subPath.slice('/people/'.length));
                const body = await readJsonBody(req);
                const updated = deps.runtime.memory.updatePerson(personId, {
                    displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
                    relationship: typeof body.relationship === 'string' ? body.relationship : undefined,
                    impression: typeof body.impression === 'string' ? body.impression : undefined,
                    commStyle: typeof body.commStyle === 'string' ? body.commStyle : undefined,
                    notes: typeof body.notes === 'string' ? body.notes : undefined,
                });
                return sendJson(res, 200, { ok: true, person: updated });
            }
            if (subPath === '/memories' && method === 'GET') {
                const query = reqUrl.searchParams.get('query') || undefined;
                const kind = (reqUrl.searchParams.get('kind') || undefined);
                const audience = reqUrl.searchParams.get('audience') || undefined;
                const limit = Number(reqUrl.searchParams.get('limit') || 60);
                const memories = query
                    ? deps.runtime.memory.searchMemories(query, limit)
                    : deps.runtime.memory.listMemories({ kind, audience, limit });
                return sendJson(res, 200, { memories, stats: formatMemoryStats(deps.runtime.memory.stats()) });
            }
            if (subPath === '/memories' && method === 'POST') {
                const body = await readJsonBody(req);
                const content = typeof body.content === 'string' ? body.content.trim() : '';
                if (!content)
                    return sendJson(res, 400, { error: '记忆内容不能为空' });
                const record = deps.runtime.memory.addMemory({
                    kind: (typeof body.kind === 'string' ? body.kind : 'fact'),
                    content,
                    subjectPersonId: typeof body.subjectPersonId === 'string' ? body.subjectPersonId : undefined,
                    audience: typeof body.audience === 'string' ? body.audience : 'shared',
                    importance: typeof body.importance === 'number' ? body.importance : 3,
                    tags: Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === 'string') : undefined,
                    pinned: body.pinned === true,
                });
                return sendJson(res, 200, { ok: true, memory: record });
            }
            if (subPath.startsWith('/memories/') && method === 'PATCH') {
                const memId = decodeURIComponent(subPath.slice('/memories/'.length));
                const body = await readJsonBody(req);
                const updated = deps.runtime.memory.updateMemory(memId, {
                    content: typeof body.content === 'string' ? body.content : undefined,
                    audience: typeof body.audience === 'string' ? body.audience : undefined,
                    importance: typeof body.importance === 'number' ? body.importance : undefined,
                    pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
                    tags: Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === 'string') : undefined,
                });
                return sendJson(res, 200, { ok: Boolean(updated), memory: updated });
            }
            if (subPath.startsWith('/memories/') && method === 'DELETE') {
                const memId = decodeURIComponent(subPath.slice('/memories/'.length));
                return sendJson(res, 200, { ok: deps.runtime.memory.forgetMemory(memId) });
            }
            if (subPath === '/episodes' && method === 'GET') {
                const conversationKey = reqUrl.searchParams.get('conversationKey') || undefined;
                const limit = Number(reqUrl.searchParams.get('limit') || 30);
                return sendJson(res, 200, {
                    episodes: deps.runtime.memory.listEpisodes({ conversationKey, limit }),
                });
            }
            if (subPath.startsWith('/episodes/') && method === 'DELETE') {
                const epId = decodeURIComponent(subPath.slice('/episodes/'.length));
                return sendJson(res, 200, { ok: deps.runtime.memory.forgetEpisode(epId) });
            }
            if (subPath === '/memory/distill' && method === 'POST') {
                const body = await readJsonBody(req);
                const conversationKey = typeof body.conversationKey === 'string' ? body.conversationKey : undefined;
                if (conversationKey) {
                    const added = await deps.distiller.flushConversation(conversationKey);
                    return sendJson(res, 200, { ok: true, added });
                }
                await deps.distiller.distillAllPending();
                return sendJson(res, 200, { ok: true });
            }
            // ── Conversations ──
            if (subPath === '/conversations' && method === 'GET') {
                return sendJson(res, 200, {
                    conversations: deps.runtime.state.conversations(deps.runtime.appId),
                });
            }
            if (subPath === '/conversations/alias' && (method === 'PATCH' || method === 'POST')) {
                const body = await readJsonBody(req);
                const target = typeof body.target === 'string' ? body.target : '';
                const alias = typeof body.alias === 'string' ? body.alias : '';
                if (!target)
                    return sendJson(res, 400, { error: '请提供目标会话 target' });
                const updated = await deps.runtime.state.renameConversation(deps.runtime.appId, target, alias);
                return sendJson(res, 200, { ok: Boolean(updated), conversation: updated });
            }
            if (subPath === '/conversations/rotate' && method === 'POST') {
                if (!deps.rotator)
                    return sendJson(res, 400, { error: '会话轮转服务未就绪' });
                const body = await readJsonBody(req);
                const target = typeof body.target === 'string' ? body.target.trim() : '';
                if (target === 'all') {
                    const batchRes = await deps.rotator.rotateAllActive('manual_ui');
                    return sendJson(res, 200, { ok: true, ...batchRes });
                }
                let scope;
                let peerId = '';
                if (target.startsWith('group:') || target.startsWith('c2c:')) {
                    const sep = target.indexOf(':');
                    scope = target.slice(0, sep);
                    peerId = target.slice(sep + 1).trim();
                }
                else if ((body.scope === 'c2c' || body.scope === 'group') &&
                    typeof body.peerId === 'string' &&
                    body.peerId.trim()) {
                    scope = body.scope;
                    peerId = body.peerId.trim();
                }
                if (!scope || !peerId) {
                    return sendJson(res, 400, { error: '请提供有效的会话 target（如 group:xxx / c2c:xxx / all）' });
                }
                const result = await deps.rotator.rotateConversation(scope, peerId, 'manual_ui', { force: true });
                return sendJson(res, 200, { ok: true, ...result });
            }
            if (subPath === '/handovers' && method === 'GET') {
                return sendJson(res, 200, { handovers: deps.runtime.memory.listHandovers(50) });
            }
            if (subPath.startsWith('/handovers/') && method === 'DELETE') {
                const key = decodeURIComponent(subPath.slice('/handovers/'.length));
                return sendJson(res, 200, { ok: deps.runtime.memory.deleteHandover(key) });
            }
            // ── Memes ──
            if (subPath === '/memes' && method === 'GET') {
                const tag = reqUrl.searchParams.get('tag') || undefined;
                const query = reqUrl.searchParams.get('query') || undefined;
                return sendJson(res, 200, deps.memes.list(tag, query));
            }
            if (subPath === '/memes/upload' && method === 'POST') {
                const body = await readJsonBody(req);
                if (typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
                    return sendJson(res, 400, { error: '请提供图片内容' });
                }
                const added = await deps.memes.addBytes(fromBase64(body.dataBase64), {
                    fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
                    tag: typeof body.tag === 'string' ? body.tag : undefined,
                    caption: typeof body.caption === 'string' ? body.caption : undefined,
                    keywords: typeof body.keywords === 'string' ? body.keywords : undefined,
                });
                return sendJson(res, 200, { ok: true, meme: added });
            }
            if (subPath === '/memes/import-zip' && method === 'POST') {
                const body = await readJsonBody(req);
                if (typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
                    return sendJson(res, 400, { error: '请提供 ZIP 文件内容' });
                }
                const resImport = await deps.memes.importZip(fromBase64(body.dataBase64), typeof body.defaultTag === 'string' ? body.defaultTag : 'daily');
                return sendJson(res, 200, { ok: true, ...resImport });
            }
            if (subPath === '/memes/export-zip' && method === 'GET') {
                const zip = await deps.memes.exportSharedZip();
                return sendBinary(res, 200, 'application/zip', zip, 'feiyu-shared-memes.zip');
            }
            if (subPath.startsWith('/memes/') && method === 'PATCH') {
                const id = decodeURIComponent(subPath.slice('/memes/'.length));
                const body = await readJsonBody(req);
                const updated = await deps.memes.updateShared(id, {
                    tag: typeof body.tag === 'string' ? body.tag : undefined,
                    caption: typeof body.caption === 'string' ? body.caption : undefined,
                    keywords: typeof body.keywords === 'string' ? body.keywords : undefined,
                });
                return sendJson(res, 200, { ok: Boolean(updated), meme: updated });
            }
            if (subPath.startsWith('/memes/') && method === 'DELETE') {
                const id = decodeURIComponent(subPath.slice('/memes/'.length));
                return sendJson(res, 200, { ok: await deps.memes.removeShared(id) });
            }
            // ── Speech ──
            if (subPath === '/speech/voices' && method === 'GET') {
                return sendJson(res, 200, {
                    speech: deps.runtime.state.speech,
                    voices: BUILTIN_VOICE_OPTIONS,
                });
            }
            if (subPath === '/speech/preview' && method === 'POST') {
                const body = await readJsonBody(req);
                const text = typeof body.text === 'string' ? body.text : '你好呀，我是大肥鱼，很高兴认识你！';
                const provider = body.provider === 'minimax' || body.provider === 'mimo' ? body.provider : deps.runtime.state.speech.provider;
                const apiKey = await deps.runtime.resolveApiKey(provider);
                const synth = await synthesizeSpeechToFile({
                    speech: deps.runtime.state.speech,
                    apiKey,
                    text,
                    outputDir: join(deps.runtime.dataDir, 'speech', 'preview'),
                    provider,
                    model: typeof body.model === 'string' ? body.model : undefined,
                    voice: typeof body.voice === 'string' ? body.voice : undefined,
                    emotion: typeof body.emotion === 'string' ? body.emotion : undefined,
                    speed: typeof body.speed === 'number' ? body.speed : undefined,
                });
                const bytes = await readFile(synth.filePath);
                return sendJson(res, 200, {
                    ok: true,
                    ...synth,
                    audioDataUrl: `data:${synth.mime};base64,${Buffer.from(bytes).toString('base64')}`,
                });
            }
            // ── Images & Deployments ──
            if (subPath === '/images' && method === 'GET') {
                return sendJson(res, 200, { items: await deps.images.list() });
            }
            if (subPath === '/images/generate' && method === 'POST') {
                const body = await readJsonBody(req);
                const cfg = deps.runtime.state.settings.images;
                const prompt = typeof body.prompt === 'string' && body.prompt.trim()
                    ? body.prompt.trim()
                    : '一只可爱的橘猫坐在窗台晒太阳，温暖治愈，细腻画风';
                const apiKey = await deps.runtime.resolveServiceKey('apimart');
                const generated = await deps.images.generate({
                    apiKey,
                    baseUrl: typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : cfg.baseUrl,
                    model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : cfg.model,
                    prompt,
                    size: typeof body.size === 'string' ? body.size : cfg.size,
                    resolution: (typeof body.resolution === 'string' ? body.resolution : cfg.resolution),
                    n: typeof body.n === 'number' ? body.n : cfg.n,
                    nsfwCheck: typeof body.nsfwCheck === 'boolean' ? body.nsfwCheck : cfg.nsfwCheck,
                    officialFallback: typeof body.officialFallback === 'boolean' ? body.officialFallback : cfg.officialFallback,
                    googleSearch: typeof body.googleSearch === 'boolean' ? body.googleSearch : cfg.googleSearch,
                    googleImageSearch: typeof body.googleImageSearch === 'boolean' ? body.googleImageSearch : cfg.googleImageSearch,
                    version: (body.version === 'flare' || body.version === 'sunburst' ? body.version : cfg.version),
                    quality: (typeof body.quality === 'string' ? body.quality : cfg.quality),
                    outputFormat: (typeof body.outputFormat === 'string' ? body.outputFormat : cfg.outputFormat),
                    outputCompression: typeof body.outputCompression === 'number' ? body.outputCompression : cfg.outputCompression,
                    background: (typeof body.background === 'string' ? body.background : cfg.background),
                    moderation: (typeof body.moderation === 'string' ? body.moderation : cfg.moderation),
                    complexity: (typeof body.complexity === 'string' ? body.complexity : cfg.complexity),
                    frameCount: typeof body.frameCount === 'number' ? body.frameCount : cfg.frameCount,
                    frameDurationMs: typeof body.frameDurationMs === 'number' ? body.frameDurationMs : cfg.frameDurationMs,
                    svgModel: typeof body.svgModel === 'string' ? body.svgModel : cfg.svgModel,
                    svgReasoningEffort: (typeof body.svgReasoningEffort === 'string' ? body.svgReasoningEffort : cfg.svgReasoningEffort),
                    selfPortrait: body.selfPortrait === true,
                    personaPhoto: deps.personaPhoto.get(),
                    timeoutMs: cfg.timeoutMs,
                    pollIntervalMs: cfg.pollIntervalMs,
                    maxWaitMs: cfg.maxWaitMs,
                    maxImageBytes: cfg.maxImageBytes,
                });
                return sendJson(res, 200, {
                    ok: true,
                    item: {
                        fileName: generated.fileName,
                        filePath: generated.filePath,
                        prompt: generated.prompt,
                        selfPortrait: generated.selfPortrait,
                        createdAt: generated.createdAt,
                        size: generated.size,
                        model: generated.model,
                    },
                    items: generated.items,
                    ...(generated.taskId ? { taskId: generated.taskId } : {}),
                });
            }
            if (subPath === '/deployments' && method === 'GET') {
                return sendJson(res, 200, { items: deps.deployments.list() });
            }
            if (subPath.startsWith('/deployments/') && method === 'DELETE') {
                const id = decodeURIComponent(subPath.slice('/deployments/'.length));
                const br = deps.runtime.state.settings.browser;
                const token = await deps.runtime.resolveServiceKey('cloudflare').catch(() => undefined);
                return sendJson(res, 200, { ok: await deps.deployments.deleteDeployment({ id, accountId: br.accountId, apiToken: token }) });
            }
            // ── Safe Media Serve ──
            if (subPath === '/media' && method === 'GET') {
                const rawPath = reqUrl.searchParams.get('path') || '';
                if (!rawPath)
                    return sendJson(res, 400, { error: '缺少 path 参数' });
                let realTarget;
                try {
                    realTarget = realpathSync(rawPath);
                }
                catch {
                    return sendJson(res, 404, { error: '文件不存在' });
                }
                const roots = safeMediaRoots();
                if (!roots.some((root) => withinPath(realTarget, root))) {
                    return sendJson(res, 403, { error: '禁止读取该路径的媒体文件' });
                }
                const data = await readFile(realTarget);
                const mime = MIME_BY_EXT[extname(realTarget).toLowerCase()] || 'application/octet-stream';
                const etag = createHash('sha1').update(data).digest('hex');
                res.writeHead(200, {
                    'content-type': mime,
                    'content-length': String(data.byteLength),
                    etag,
                    'cache-control': 'private, max-age=300',
                });
                res.end(data);
                return;
            }
            // ── Autonomous Life ──
            if (subPath === '/life' && method === 'GET') {
                return sendJson(res, 200, deps.life.status());
            }
            if (subPath === '/life/wake' && method === 'POST') {
                const body = await readJsonBody(req);
                const reason = typeof body.reason === 'string' ? body.reason : '管理后台手动唤醒';
                return sendJson(res, 200, await deps.life.wakeNow(reason, { wait: false }));
            }
            if (subPath === '/life/cancel' && method === 'POST') {
                deps.life.cancel();
                return sendJson(res, 200, { ok: true, life: deps.life.status() });
            }
            // ── Encrypted Backup & Restore (v2) ──
            if (subPath === '/backup/export' && method === 'POST') {
                const body = await readJsonBody(req);
                const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
                const out = await deps.backup.exportBackup(passphrase);
                return sendJson(res, 200, {
                    ok: true,
                    fileName: out.fileName,
                    entryCount: out.entryCount,
                    dataBase64: Buffer.from(out.bytes).toString('base64'),
                });
            }
            if (subPath === '/backup/inspect' && method === 'POST') {
                const body = await readJsonBody(req);
                const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
                const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
                const result = await deps.backup.inspectBackup(fromBase64(dataBase64), passphrase);
                return sendJson(res, 200, { ok: true, ...result });
            }
            if (subPath === '/backup/restore' && method === 'POST') {
                const body = await readJsonBody(req);
                const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
                const dataBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';
                const result = await deps.backup.restoreBackup(fromBase64(dataBase64), passphrase);
                return sendJson(res, 200, { ok: true, ...result });
            }
            if (subPath === '/data/clear' && method === 'POST') {
                const body = await readJsonBody(req);
                const clearConversations = body.conversations !== false;
                const clearKnowledge = body.knowledge !== false;
                const clearPeople = body.people !== false;
                const clearMediaCache = body.mediaCache !== false;
                if (!clearConversations && !clearKnowledge && !clearPeople && !clearMediaCache) {
                    return sendJson(res, 400, { error: '请至少选择一项要清除的数据' });
                }
                const cleared = await deps.runtime.withMaintenance(async () => {
                    if (clearKnowledge || clearPeople) {
                        await deps.distiller.cancelPending();
                    }
                    let sessions = 0;
                    let bindings = 0;
                    let conversations = 0;
                    let effects = 0;
                    let sessionFiles = 0;
                    if (clearConversations) {
                        const mgrIds = (await deps.runtime.gateway?.manager?.resetAllSessions?.()) ?? [];
                        const stateRes = await deps.runtime.state.clearRuntimeData();
                        const lifeRes = await deps.life.resetRuntimeState();
                        deps.clearHistory?.();
                        const allSessionIds = new Set([
                            ...mgrIds,
                            ...stateRes.sessionIds,
                            ...(lifeRes.previousSessionId ? [lifeRes.previousSessionId] : []),
                        ]);
                        sessions = allSessionIds.size;
                        bindings = stateRes.bindingsCleared;
                        conversations = stateRes.conversationsCleared;
                        effects = stateRes.effectsCleared;
                        sessionFiles = await removeSessionFiles(allSessionIds).catch(() => 0);
                    }
                    const memRes = clearKnowledge || clearPeople || clearConversations
                        ? deps.runtime.memory.clearData({
                            knowledge: clearKnowledge,
                            people: clearPeople,
                            conversations: clearConversations,
                        })
                        : {
                            memoriesCleared: 0,
                            episodesCleared: 0,
                            pendingTurnsCleared: 0,
                            handoversCleared: 0,
                            peopleCleared: 0,
                            groupMembersCleared: 0,
                        };
                    let mediaFiles = 0;
                    if (clearMediaCache) {
                        const mediaDir = join(deps.runtime.dataDir, 'qq-media');
                        const countFiles = async (dir) => {
                            const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
                            let n = 0;
                            for (const entry of entries) {
                                if (entry.isDirectory())
                                    n += await countFiles(join(dir, entry.name));
                                else
                                    n += 1;
                            }
                            return n;
                        };
                        mediaFiles = await countFiles(mediaDir);
                        await rm(mediaDir, { recursive: true, force: true }).catch(() => { });
                        await mkdir(mediaDir, { recursive: true }).catch(() => { });
                    }
                    return {
                        sessions,
                        bindings,
                        conversations,
                        effects,
                        sessionFiles,
                        memories: memRes.memoriesCleared,
                        episodes: memRes.episodesCleared,
                        pendingTurns: memRes.pendingTurnsCleared,
                        handovers: memRes.handoversCleared,
                        people: memRes.peopleCleared,
                        groupMembers: memRes.groupMembersCleared,
                        mediaFiles,
                    };
                }, false, { skipDistill: true });
                return sendJson(res, 200, { ok: true, cleared });
            }
            return sendJson(res, 404, { error: `未知接口: ${method} ${subPath}` });
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            return sendJson(res, 400, { error: msg });
        }
    };
    return routes.register({
        kind: 'prefix',
        path: COMPANION_API_PATH,
        handler: handlePrefix,
    });
}
//# sourceMappingURL=routes.js.map
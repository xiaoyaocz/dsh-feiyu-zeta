import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, join, resolve } from 'node:path';
import { credentialRef } from '@deepseek-ai/dsh-credentials';
import { attachCompanionPrompt } from "../persona/prompt-builder.js";
import { toLosslessJson } from "../shared/tool-output.js";
import { PLUGIN_ROOT, resolveDshHome, withinPath } from "../shared/utils.js";
import { stripBubbleDelimiters } from "../qq/outbound-buffer.js";
import { DelegationRegistry } from "./delegation.js";
import { requestAuthority, toolDenial } from "./permissions.js";
import { ensureSessionPermissionMode } from "./session-permissions.js";
import { PUBLIC_SPACE, qqConversationKey, spaceDirectory } from "./state.js";
import { TaskFiles } from "./task-files.js";
import { ToolCapabilityRegistry } from "./tool-capabilities.js";
export function parseContactTarget(target) {
    const trimmed = target.trim();
    const m = /^(?:(c2c):([^\s:@]{1,256})|(group):([^\s:@]{1,256})(?:@([^\s:@]{1,256}))?)$/u.exec(trimmed);
    if (!m) {
        throw new Error('发送目标格式应为 c2c:openid、group:openid 或 group:openid@memberOpenId');
    }
    if (m[1] === 'c2c' && m[2]) {
        const conversationTarget = `c2c:${m[2]}`;
        return {
            scope: 'c2c',
            peerId: m[2],
            conversationTarget,
            canonicalTarget: conversationTarget,
        };
    }
    const peerId = m[4];
    const mentionOpenId = m[5];
    const conversationTarget = `group:${peerId}`;
    return {
        scope: 'group',
        peerId,
        ...(mentionOpenId ? { mentionOpenId } : {}),
        conversationTarget,
        canonicalTarget: mentionOpenId ? `${conversationTarget}@${mentionOpenId}` : conversationTarget,
    };
}
const CREDENTIAL_NAMES = {
    mimo: 'ZETA_MIMO_API_KEY',
    minimax: 'ZETA_MINIMAX_API_KEY',
    cloudflare: 'ZETA_CLOUDFLARE_API_TOKEN',
    apimart: 'ZETA_APIMART_API_KEY',
};
const keyRef = (provider) => credentialRef(CREDENTIAL_NAMES[provider]);
const digest = (text) => createHash('sha256').update(text).digest('hex');
const agentId = (agent) => agent?.session?.id ??
    agent?.id ??
    '';
export function dayInZone(timeZone, now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function quietNow(start, end, timeZone, now = new Date()) {
    if (start === end)
        return false;
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now));
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}
export class CompanionRuntime {
    ctx;
    state;
    memory;
    appId;
    gateway;
    distiller;
    personaPhotoProvider;
    lifeContextProvider;
    calls = new AsyncLocalStorage();
    attachments = new Map();
    requests = new Map();
    securedAgents = new WeakSet();
    promptedAgents = new WeakSet();
    agentDisposers = new Map();
    installDisposers = [];
    managementAgents = new WeakMap();
    ordinaryTools = new ToolCapabilityRegistry();
    lifeLeases = new Map();
    writeOperations = new Map();
    maintenanceCleanups = new Set();
    sendChain = Promise.resolve();
    fileRoots = [];
    access;
    qqConfiguration;
    maintenanceGate;
    restartLock = false;
    _disposed = false;
    dataDir;
    selfSpace = PUBLIC_SPACE;
    taskFiles;
    delegation;
    get disposed() {
        return this._disposed;
    }
    get unavailable() {
        return this._disposed || this.state.closed;
    }
    constructor(ctx, state, memory, appId, directory) {
        this.ctx = ctx;
        this.state = state;
        this.memory = memory;
        this.appId = appId;
        this.dataDir = resolve(directory || join(resolveDshHome(), 'zeta'));
        this.taskFiles = new TaskFiles({
            dataDir: this.dataDir,
            workRoots: () => this.fileRoots,
            readRoots: () => this.publicFileRoots(),
            protectedRoots: () => [this.dataDir, resolveDshHome(), PLUGIN_ROOT],
            attachments: (agent) => this.allowedInputFiles(this.delegation.owner(agent) ?? agent),
            cwd: (agent) => {
                try {
                    const service = agent?.ctx?.get?.('workingDirectory')
                        ?? this.ctx.get('workingDirectory');
                    return service?.get(agent.session) || this.fileRoots[0] || join(this.dataDir, 'artifacts');
                }
                catch {
                    return this.fileRoots[0] ?? join(this.dataDir, 'artifacts');
                }
            },
            setCwd: (agent, path, signal) => {
                const service = agent?.ctx?.get?.('workingDirectory')
                    ?? this.ctx.get('workingDirectory');
                if (!service)
                    throw new Error('当前宿主未提供工作目录服务');
                return service.set(agent, path, signal);
            },
        });
        this.delegation = new DelegationRegistry({
            getAgent: (id) => this.ctx.agents?.get(id),
            isOwnedBy: (id, parent) => this.ctx.agents?.isOwnedBy?.(id, parent) ?? false,
            leaseFor: (root) => {
                if (this.isLifeAgent(root))
                    return this.lifeLeases.get(agentId(root));
                const req = this.requests.get(agentId(root));
                return req ? { handle: req.handle, signal: req.controller.signal } : undefined;
            },
            isProtectedRoot: (id) => {
                if (this.unavailable)
                    return false;
                return !!this.state.binding(id) || id === this.state.life.sessionId;
            },
            isCurrent: (root, handle) => {
                if (this.unavailable)
                    return false;
                if (this.isLifeAgent(root)) {
                    const lease = this.lifeLeases.get(agentId(root));
                    return this.state.settings.life.enabled && lease?.handle === handle && !lease.signal.aborted;
                }
                const req = this.requests.get(agentId(root));
                const binding = this.bindingFor(root);
                return (req?.handle === handle &&
                    !req.controller.signal.aborted &&
                    !!binding &&
                    binding.appId === this.appId &&
                    this.allowsConversation(binding.scope, binding.peerId) &&
                    (!req.authority.administrator || (!!req.authority.senderId && this.isAdministrator(req.authority.senderId))));
            },
            onAdopt: (child) => {
                const childAgent = child;
                if (childAgent.ctx)
                    this.composeAgent(childAgent.ctx, childAgent);
            },
            drainChildren: async (parent, ids) => {
                const ownerCtx = parent?.ctx;
                const service = (ownerCtx?.get?.('subagents')
                    ?? this.ctx.get?.('subagents'));
                if (service?.drainChildren)
                    await service.drainChildren(parent, ids);
            },
            cwdDenial: (root, cwd) => this.isLifeFullAccess(root) || this.authorityFor(root)?.administrator
                ? undefined
                : this.taskFiles.denial(root, 'working_directory', { cd: cwd }),
        });
    }
    isLifeFullAccess(agent) {
        return (this.state.settings.life.fullAccess &&
            (this.isLifeAgent(agent) || this.isLifeAgent(this.delegation.owner(agent))));
    }
    publicFileRoots() {
        return [
            join(this.dataDir, 'persona'),
            join(this.dataDir, 'memes', 'shared'),
            join(this.dataDir, 'speech', spaceDirectory(this.selfSpace)),
            join(this.dataDir, 'images', spaceDirectory(this.selfSpace)),
            join(this.dataDir, 'browser', 'screenshots', spaceDirectory(this.selfSpace)),
            join(this.dataDir, 'qq-media'),
            resolve(PLUGIN_ROOT, 'vendor/dsh-meme/memes'),
        ];
    }
    registerOrdinaryTool(definition, capability, check) {
        return this.ordinaryTools.register(definition, capability, check);
    }
    attachGateway(gateway, appId = this.appId) {
        this.appId = appId;
        this.gateway = gateway;
        gateway.manager.onComposeAgent = (agentCtx, agent) => this.composeAgent(agentCtx, agent);
        gateway.manager.onBeforeDropSession = async (conversationKey) => {
            await this.distiller?.flushConversation(conversationKey);
        };
    }
    configureFileRoots(roots) {
        this.fileRoots = roots.map((r) => resolve(r));
    }
    configureQQ(config) {
        this.qqConfiguration = structuredClone(config);
        this.configureFileRoots([config.cwd || process.cwd(), ...config.sendFile.extraRoots]);
    }
    exportQQConfiguration() {
        return structuredClone(this.qqConfiguration ?? { appId: this.appId, appSecret: '', zeta: { connectQQ: false } });
    }
    configureAccess(access) {
        this.access = structuredClone(access);
    }
    allowsConversation(scope, peerId) {
        const mode = scope === 'c2c' ? this.access?.c2cMode : this.access?.groupMode;
        const allowed = scope === 'c2c' ? this.access?.c2cAllow : this.access?.groupAllow;
        return mode !== 'disabled' && (mode !== 'allowlist' || !!allowed?.some((id) => id === peerId || id === '*'));
    }
    get maintenance() {
        if (this.unavailable)
            return true;
        const migration = this.state.migration;
        return (!!this.maintenanceGate ||
            this.restartLock ||
            migration?.status === 'restoring' ||
            (migration?.status === 'complete' && this.dataDir !== migration.dataRoot));
    }
    get engine() {
        return this.memory;
    }
    requireWritable() {
        if (this.maintenance)
            throw new Error('插件正在备份或恢复中，请稍后再试');
    }
    assertMemoryEnabled() {
        if (!this.state.settings.memory.enabled)
            throw new Error('记忆功能已关闭');
    }
    beginWriteOperation(controller) {
        this.requireWritable();
        let finish;
        const done = new Promise((r) => { finish = r; });
        this.writeOperations.set(controller, { done, finish });
        return () => {
            this.writeOperations.delete(controller);
            finish();
        };
    }
    onMaintenance(cleanup) {
        this.maintenanceCleanups.add(cleanup);
        return () => this.maintenanceCleanups.delete(cleanup);
    }
    async waitForMaintenance(signal) {
        if (this.unavailable)
            throw new Error('插件正在卸载或重新加载，请稍后再试');
        if (this.restartLock)
            throw new Error('恢复已完成，请重启 DSH');
        const migration = this.state.migration;
        if (migration?.status === 'restoring' || (migration?.status === 'complete' && this.dataDir !== migration.dataRoot)) {
            throw new Error('迁移尚未完成，请先在管理页完成恢复并重启 DSH');
        }
        const gate = this.maintenanceGate;
        if (!gate)
            return;
        if (!signal) {
            await gate.promise;
            if (this.restartLock)
                throw new Error('恢复已完成，请重启 DSH');
            return;
        }
        signal.throwIfAborted();
        await new Promise((resolveWait, reject) => {
            const abort = () => reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
            void gate.promise.then(() => {
                signal.removeEventListener('abort', abort);
                resolveWait();
            });
        });
        signal.throwIfAborted();
        if (this.restartLock)
            throw new Error('恢复已完成，请重启 DSH');
    }
    async withMaintenance(work, lockAfter = false, options) {
        if (this.maintenanceGate || this.restartLock)
            throw new Error('已有备份或恢复正在进行');
        let release;
        const promise = new Promise((done) => { release = done; });
        this.maintenanceGate = { promise, release };
        try {
            const pending = [...this.writeOperations.entries()];
            for (const [ctl] of pending)
                ctl.abort();
            await Promise.all(pending.map(([, op]) => op.done));
            await this.gateway?.manager.quiesce();
            const lifeAgent = this.state.life.sessionId ? this.ctx.agents.get(this.state.life.sessionId) : undefined;
            if (lifeAgent) {
                lifeAgent.cancel({ kind: 'user' });
                await lifeAgent.whenIdle();
            }
            await this.sendChain;
            if (!options?.skipDistill) {
                await this.distiller?.distillAllPending().catch(() => { });
            }
            for (const cleanup of this.maintenanceCleanups)
                await cleanup();
            const result = await work();
            if (lockAfter)
                this.restartLock = true;
            return result;
        }
        finally {
            this.maintenanceGate = undefined;
            release();
        }
    }
    trackAgentDisposer(agent, dispose) {
        if (typeof dispose !== 'function')
            return;
        let set = this.agentDisposers.get(agent);
        if (!set) {
            set = new Set();
            this.agentDisposers.set(agent, set);
        }
        set.add(dispose);
    }
    detachAgent(agent) {
        if (!agent || typeof agent !== 'object')
            return;
        const disposers = this.agentDisposers.get(agent);
        if (disposers) {
            this.agentDisposers.delete(agent);
            for (const dispose of [...disposers].reverse()) {
                try {
                    dispose();
                }
                catch {
                    // Ignore individual teardown errors
                }
            }
        }
        this.securedAgents.delete(agent);
        this.promptedAgents.delete(agent);
    }
    composeAgent(agentCtx, agent) {
        if (this.unavailable)
            return;
        this.secureAgent(agent, agentCtx);
        if (this.promptedAgents.has(agent))
            return;
        const disposePrompt = attachCompanionPrompt(agentCtx, () => {
            if (this.unavailable) {
                this.detachAgent(agent);
                return undefined;
            }
            return this.buildPromptInput(agent);
        });
        this.trackAgentDisposer(agent, disposePrompt);
        this.promptedAgents.add(agent);
    }
    recomposeLiveAgents() {
        if (this.unavailable)
            return;
        const ids = new Set();
        const lifeSessionId = this.state.life.sessionId;
        if (lifeSessionId)
            ids.add(lifeSessionId);
        for (const binding of this.state.bindings()) {
            if (binding.sessionId)
                ids.add(binding.sessionId);
        }
        for (const id of ids) {
            try {
                const live = this.ctx.agents?.get?.(id);
                if (live?.ctx)
                    this.composeAgent(live.ctx, live);
            }
            catch {
                // Ignore individual live agent re-composition errors
            }
        }
    }
    abortActiveRequests() {
        for (const [id, req] of this.requests) {
            req.controller.abort(new Error('插件正在卸载或重新加载'));
            req.detach();
            const agent = this.ctx.agents?.get?.(id);
            if (agent)
                void this.delegation.revoke(agent, req.handle).catch(() => { });
        }
        this.requests.clear();
        this.lifeLeases.clear();
    }
    dispose() {
        if (this._disposed)
            return;
        this._disposed = true;
        this.abortActiveRequests();
        for (const agent of [...this.agentDisposers.keys()]) {
            this.detachAgent(agent);
        }
        for (const dispose of this.installDisposers.splice(0).reverse()) {
            try {
                dispose();
            }
            catch {
                // Ignore individual teardown errors
            }
        }
    }
    buildPromptInput(agent) {
        const isSubagent = this.delegation.has(agent);
        const isLife = !isSubagent && this.isLifeAgent(agent);
        const binding = isSubagent || isLife ? undefined : this.bindingFor(agent);
        const req = this.requestContext(agent);
        return {
            settings: this.state.settings,
            qqConfig: this.qqConfiguration,
            binding,
            isLife,
            isSubagent,
            artifactsDir: this.taskFiles.artifactsDir,
            personaPhoto: this.personaPhotoProvider?.(),
            memoryEngine: this.memory,
            turnMeta: req
                ? {
                    ...req.turnMeta,
                    isAdmin: !!(req.authority.administrator && req.authority.senderId && this.isAdministrator(req.authority.senderId)),
                    adminCwd: this.qqConfiguration?.cwd || process.cwd(),
                }
                : undefined,
            lifeContext: isLife ? this.lifeContextProvider?.() : undefined,
        };
    }
    async bindRecord(record) {
        await this.state.bind({
            key: qqConversationKey(this.appId, record.scope, record.peerId),
            appId: this.appId,
            scope: record.scope,
            peerId: record.peerId,
            sessionId: record.sessionId,
            title: record.scope === 'group' ? `群 ${record.peerId}` : `私聊 ${record.peerId}`,
        });
        if (record.agent.ctx)
            this.composeAgent(record.agent.ctx, record.agent);
    }
    secureAgent(agent, explicitCtx) {
        if (this.unavailable)
            return;
        const targetCtx = (explicitCtx ?? agent.ctx);
        if (!targetCtx || this.securedAgents.has(agent))
            return;
        const tools = targetCtx.tools;
        if (!tools)
            return;
        const disposeGuard = tools.guard((exec) => {
            if (this.unavailable) {
                this.detachAgent(agent);
                return undefined;
            }
            return this.denialFor(agent, exec.name, exec.arguments, exec.signal);
        });
        let disposeMode;
        try {
            if (tools.schemas(agent).some((s) => s.name === 'run_code')) {
                disposeMode = tools.presentAs('native');
                if (tools.schemas(agent).some((s) => s.name === 'run_code')) {
                    throw new Error('请将当前 Agent 预设的 PTC 模式切换为 native（禁用 run_code）');
                }
            }
            this.trackAgentDisposer(agent, disposeGuard);
            this.trackAgentDisposer(agent, disposeMode);
            this.securedAgents.add(agent);
        }
        catch (error) {
            disposeGuard();
            disposeMode?.();
            throw error;
        }
    }
    beginRequest(agent, sources, group, turnMeta, signal) {
        const id = agentId(agent);
        const prev = this.requests.get(id);
        prev?.controller.abort();
        prev?.detach();
        if (prev)
            void this.delegation.revoke(agent, prev.handle).catch(() => { });
        const controller = new AbortController();
        const abort = () => controller.abort(signal?.reason);
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted)
            abort();
        const key = digest(JSON.stringify([
            this.appId,
            id,
            sources.length && sources.every((s) => s.messageId)
                ? sources.map(({ senderId, messageId }) => [senderId, messageId])
                : randomUUID(),
        ]));
        const handle = randomUUID();
        this.requests.set(id, {
            authority: requestAuthority(this.appId, sources, this.state.settings.security.administrators),
            group,
            groupSkipped: false,
            key,
            handle,
            controller,
            detach: () => signal?.removeEventListener('abort', abort),
            deliveredText: new Set(),
            deliveredFiles: new Set(),
            deliveredCurrentChatViaTool: false,
            deliveredCurrentChatTexts: [],
            turnMeta,
        });
        return handle;
    }
    endRequest(agent, expectedHandle) {
        const id = agentId(agent);
        const req = this.requests.get(id);
        if (expectedHandle && req?.handle !== expectedHandle)
            return;
        req?.controller.abort();
        req?.detach();
        if (req)
            void this.delegation.revoke(agent, req.handle).catch(() => { });
        this.requests.delete(id);
    }
    skipGroupTurn(agent) {
        const req = this.requests.get(agentId(agent));
        if (!req?.group)
            throw new Error('只有群聊回合可以调用 chat_skip');
        if (req.deliveredText.size > 0 || req.deliveredFiles.size > 0) {
            throw new Error('本轮已经发出了消息，不能再跳过');
        }
        req.groupSkipped = true;
        return { skipped: true };
    }
    isGroupSkipped(agent) {
        return this.requests.get(agentId(agent))?.groupSkipped === true;
    }
    requestKeyFor(agent) {
        if (this.isLifeAgent(agent)) {
            const run = this.state.life.claimedRunId || this.state.life.runId;
            return run ? `life:${run}` : undefined;
        }
        return this.requestContext(agent)?.key;
    }
    requestContext(agent) {
        const call = this.calls.getStore();
        return call?.actor === agentId(agent) ? call.request : this.requests.get(agentId(agent));
    }
    noteReplyDelivered(agent, target, text, expectedHandle) {
        const req = this.requests.get(agentId(agent));
        const binding = this.bindingFor(agent);
        if (!req ||
            req.controller.signal.aborted ||
            (expectedHandle && req.handle !== expectedHandle) ||
            !binding ||
            (target && target !== `${binding.scope}:${binding.peerId}`)) {
            return;
        }
        if (text?.trim())
            req.deliveredText.add(digest(text.trim().replaceAll('\r\n', '\n')));
    }
    hasDeliveredText(agent, text) {
        const req = this.requests.get(agentId(agent));
        if (!req || req.controller.signal.aborted)
            return false;
        return req.deliveredText.has(digest(text.trim().replaceAll('\r\n', '\n')));
    }
    noteCurrentChatToolText(agent, text, expectedHandle) {
        const req = this.requests.get(agentId(agent));
        if (!req || req.controller.signal.aborted || (expectedHandle && req.handle !== expectedHandle))
            return;
        req.deliveredCurrentChatViaTool = true;
        const cleaned = text.trim();
        if (cleaned && !req.deliveredCurrentChatTexts.includes(cleaned)) {
            req.deliveredCurrentChatTexts.push(cleaned);
        }
    }
    hasDeliveredCurrentChatViaTool(agent) {
        const req = this.requests.get(agentId(agent));
        return !!req && !req.controller.signal.aborted && req.deliveredCurrentChatViaTool;
    }
    getDeliveredCurrentChatTexts(agent) {
        const req = this.requests.get(agentId(agent));
        if (!req || req.controller.signal.aborted)
            return [];
        return [...req.deliveredCurrentChatTexts];
    }
    async hasDeliveredFile(agent, path) {
        const req = this.requests.get(agentId(agent));
        if (!req?.deliveredFiles.size || req.controller.signal.aborted)
            return false;
        try {
            const info = await stat(path);
            return info.isFile() && info.size <= 30 * 1024 * 1024 && req.deliveredFiles.has(digest(await readFile(path)));
        }
        catch {
            return false;
        }
    }
    isAdministrator(senderId) {
        return this.state.settings.security.administrators.includes(senderId);
    }
    authorityFor(agent) {
        if (this.delegation.has(agent))
            return undefined;
        const req = this.requestContext(agent);
        return req?.controller.signal.aborted ? undefined : req?.authority;
    }
    canApprove(agent, senderId) {
        if (this.isLifeAgent(agent) || this.delegation.has(agent))
            return false;
        const req = this.requestContext(agent);
        return (!!req?.authority.administrator &&
            !req.controller.signal.aborted &&
            !!req.authority.senderId &&
            this.isAdministrator(req.authority.senderId) &&
            (!senderId || req.authority.senderId === senderId) &&
            (!req.group || !req.groupSkipped));
    }
    noteAttachments(agent, files) {
        const id = agentId(agent);
        const prev = this.attachments.get(id) ?? [];
        const merged = [...new Set([...prev, ...files])].slice(-32);
        this.attachments.set(id, merged);
    }
    allowedInputFiles(agent) {
        const req = this.requestContext(agent);
        const fromTurn = req?.turnMeta.recentAttachmentPaths ?? [];
        const stored = this.attachments.get(agentId(agent)) ?? [];
        return [...new Set([...stored, ...fromTurn])];
    }
    imageDenial(agent, file) {
        if (typeof file !== 'string' || !isAbsolute(file) || file.includes('\0')) {
            return '看图请使用本地图片绝对路径。';
        }
        if (!this.isLifeAgent(agent)) {
            const match = this.allowedInputFiles(agent).find((c) => {
                try {
                    return realpathSync(c) === realpathSync(file);
                }
                catch {
                    return false;
                }
            });
            if (match)
                return undefined;
        }
        const roots = [
            join(this.dataDir, 'persona'),
            join(this.dataDir, 'memes', 'shared'),
            join(this.dataDir, 'images', spaceDirectory(this.selfSpace)),
            join(this.dataDir, 'browser', 'screenshots', spaceDirectory(this.selfSpace)),
            join(this.dataDir, 'artifacts'),
            resolve(PLUGIN_ROOT, 'vendor/dsh-meme/memes'),
        ];
        let realTarget;
        try {
            realTarget = realpathSync(file);
        }
        catch {
            return '图片不存在或无法读取。';
        }
        const allowed = roots.some((root) => {
            try {
                return withinPath(realTarget, realpathSync(root));
            }
            catch {
                return withinPath(realTarget, resolve(root));
            }
        });
        return allowed ? undefined : '只能读取当前聊天收到的图片、人设图或公共表情/素材图片。';
    }
    denialFor(agent, name, args, signal) {
        const life = this.isLifeAgent(agent);
        const lifeFullAccess = this.isLifeFullAccess(agent);
        if (life && !lifeFullAccess && ['subagent', 'subagent_fork', 'send_message', 'interrupt_agent', 'list_agents'].includes(name)) {
            return '自主生活保持直接执行，不委派子代理。';
        }
        const delegated = this.delegation.has(agent);
        if (delegated || ['subagent', 'subagent_fork', 'send_message', 'interrupt_agent', 'list_agents'].includes(name)) {
            const delDenial = this.delegation.denial(agent, name, args, signal);
            if (delDenial)
                return delDenial;
        }
        const owner = this.delegation.owner(agent) ?? agent;
        const req = this.requestContext(owner);
        if (signal?.aborted || req?.controller.signal.aborted) {
            return '当前回合已停止，不再执行工具。';
        }
        if (name === 'life_plan_next' && !life)
            return '只有自主生活空间可以使用 life_plan_next';
        if (life && !this.state.settings.life.enabled)
            return '自主生活已关闭';
        const authority = life || delegated ? undefined : req?.authority;
        const current = authority?.administrator && (!authority.senderId || !this.isAdministrator(authority.senderId))
            ? { ...authority, administrator: false }
            : authority;
        const grant = this.ordinaryTools.evaluate(this.ctx.tools?.get?.(name, agent), args);
        if (grant?.denial && !current?.administrator && !lifeFullAccess)
            return grant.denial;
        const denial = toolDenial(name, current, !life && req?.group ? req.groupSkipped : false, life ? 'life' : 'qq', grant?.capability, { lifeFullAccess });
        if (denial)
            return denial;
        if (!current?.administrator && !lifeFullAccess && this.taskFiles.handles(name)) {
            return this.taskFiles.denial(agent, name, args);
        }
        if (name === 'inspect_image' && ((life && !lifeFullAccess) || (!life && !current?.administrator))) {
            const image = args?.path ?? args?.image;
            if (typeof image === 'string' && /^https?:\/\//iu.test(image))
                return undefined;
            return this.imageDenial(owner, image);
        }
        if (name === 'read_image' && ((life && !lifeFullAccess) || (!life && !current?.administrator))) {
            return this.imageDenial(owner, args?.file_path);
        }
        return undefined;
    }
    bindingFor(agent) {
        if (agent && typeof agent === 'object' && this.managementAgents.has(agent)) {
            return this.managementAgents.get(agent);
        }
        const id = agentId(agent);
        const rec = this.gateway?.manager?.findByAgent?.(agent);
        if (rec) {
            return {
                key: qqConversationKey(this.appId, rec.scope, rec.peerId),
                appId: this.appId,
                scope: rec.scope,
                peerId: rec.peerId,
                sessionId: id,
            };
        }
        if (this.unavailable)
            return undefined;
        return id ? this.state.binding(id) : undefined;
    }
    isLifeAgent(agent) {
        if (this.unavailable)
            return false;
        const id = agentId(agent);
        return !!id && id === this.state.life.sessionId;
    }
    isHostAgent(agent) {
        if (this.unavailable || !agent || typeof agent !== 'object' || this.managementAgents.has(agent))
            return false;
        if (this.delegation.has(agent) || this.isLifeAgent(agent) || this.bindingFor(agent))
            return false;
        const id = agentId(agent);
        if (!id)
            return false;
        const isOwnedBy = this.ctx.agents?.isOwnedBy;
        if (typeof isOwnedBy === 'function') {
            const lifeId = this.state.life.sessionId;
            const lifeAgent = lifeId ? this.ctx.agents?.get?.(lifeId) : undefined;
            if (lifeAgent && isOwnedBy(id, lifeAgent))
                return false;
            for (const b of this.state.bindings()) {
                const boundAgent = b.sessionId ? this.ctx.agents?.get?.(b.sessionId) : undefined;
                if (boundAgent && isOwnedBy(id, boundAgent))
                    return false;
            }
        }
        return true;
    }
    isScheduledAgent(agent, incoming) {
        if (incoming?.some((m) => m?.source?.kind === 'schedule'))
            return true;
        const events = agent?.session?.snapshotEvents?.() ?? agent?.session?.events ?? [];
        for (const ev of events) {
            if (ev.type !== 'user/message')
                continue;
            const msg = (ev.data?.message ?? ev.message);
            if (msg?.source?.kind === 'schedule')
                return true;
        }
        return false;
    }
    isIdentityActor(agent) {
        if (this.unavailable || !agent || typeof agent !== 'object' || this.managementAgents.has(agent))
            return false;
        if (this.delegation.has(agent))
            return false;
        if (this.isLifeAgent(agent))
            return this.state.settings.life.enabled;
        const binding = this.bindingFor(agent);
        if (binding)
            return binding.appId === this.appId && this.allowsConversation(binding.scope, binding.peerId);
        return this.isHostAgent(agent);
    }
    managementAgent() {
        const route = {
            key: this.selfSpace,
            appId: this.appId,
            scope: 'c2c',
            peerId: 'management',
            sessionId: `management-${randomUUID()}`,
        };
        const agent = { id: route.sessionId, session: { id: route.sessionId } };
        this.managementAgents.set(agent, route);
        return agent;
    }
    spaceFor(agent) {
        if (this.delegation.has(agent)) {
            if (!this.delegation.owner(agent))
                throw new Error('子任务已失效');
            return this.selfSpace;
        }
        if (this.isLifeAgent(agent) || this.isHostAgent(agent))
            return this.selfSpace;
        const binding = this.bindingFor(agent);
        if (!binding || binding.appId !== this.appId)
            throw new Error('当前会话未关联 QQ 陪伴上下文');
        return this.selfSpace;
    }
    async directoryFor(agent, kind) {
        const space = this.spaceFor(agent);
        const dir = join(this.dataDir, kind, kind === 'memes' ? 'shared' : spaceDirectory(space));
        await mkdir(dir, { recursive: true });
        return dir;
    }
    recallScopeFor(agent) {
        const sharePrivateAcrossChats = this.state.settings.memory.sharePrivateAcrossChats;
        if (this.isLifeAgent(agent)) {
            return {
                scope: 'life',
                peerId: 'life',
                conversationKey: 'self:life',
                speakerPersonIds: [],
                sharePrivateAcrossChats,
            };
        }
        const binding = this.bindingFor(agent);
        if (binding) {
            const req = this.requestContext(agent);
            return {
                scope: binding.scope,
                peerId: binding.peerId,
                conversationKey: binding.key,
                speakerPersonIds: req?.turnMeta.speakerPersonIds ?? [],
                sharePrivateAcrossChats,
            };
        }
        if (this.isHostAgent(agent)) {
            const sid = agentId(agent);
            return {
                scope: 'life',
                peerId: 'host',
                conversationKey: sid ? `self:host:${sid}` : 'self:host',
                speakerPersonIds: [],
                sharePrivateAcrossChats: true,
            };
        }
        throw new Error('当前会话没有可信 QQ 身份');
    }
    conversations() {
        return this.state
            .conversations(this.appId)
            .filter((r) => this.allowsConversation(r.scope, r.peerId))
            .map((r) => {
            const sid = this.gateway?.manager?.currentSessionIdFor?.(r.scope, r.peerId) ?? r.sessionId;
            return { ...r, ...(sid !== undefined ? { sessionId: sid } : {}) };
        });
    }
    conversation(target) {
        const rec = this.conversations().find((v) => v.target === target);
        if (!rec)
            throw new Error('未知 QQ 会话，请先用 qq_conversations 查询真实 target');
        return rec;
    }
    readableConversation(agent, target) {
        const cleanTarget = target.trim();
        const existing = this.conversations().find((v) => v.target === cleanTarget);
        const candidate = existing ? undefined : this.listContactCandidates().find((c) => c.target === cleanTarget && c.kind !== 'group_mention');
        const rec = existing ?? (candidate && this.appId
            ? {
                key: qqConversationKey(this.appId, candidate.scope, candidate.peerId),
                appId: this.appId,
                scope: candidate.scope,
                peerId: candidate.peerId,
                target: candidate.target,
                title: candidate.label,
                lastSeenAt: candidate.lastSeenAt,
                active: candidate.active,
            }
            : undefined);
        if (!rec)
            throw new Error('未知 QQ 会话，请先用 qq_conversations 查询真实 target');
        if (this.isLifeAgent(agent)) {
            const cfg = this.state.settings.life;
            if (!cfg.readAllKnown && !cfg.readTargets.includes(cleanTarget)) {
                throw new Error('此会话不在自主生活的可读取名单中');
            }
        }
        else if (this.isHostAgent(agent)) {
            // Scheduled task and local DSH host sessions may inspect known QQ conversations
        }
        else {
            const binding = this.bindingFor(agent);
            if (!binding)
                throw new Error('当前会话没有可信 QQ 身份');
            if (`${binding.scope}:${binding.peerId}` !== cleanTarget && !this.state.settings.conversations.allowCrossRead) {
                throw new Error('跨会话读取尚未开启');
            }
        }
        return rec;
    }
    knownTargetSetFromRaw(candidates) {
        const set = new Set();
        for (const c of candidates) {
            if (c.active)
                set.add(c.target);
        }
        return set;
    }
    isLifeTargetAllowed(parsed, knownSet) {
        const cfg = this.state.settings.life;
        if (cfg.blockedTargets.includes(parsed.canonicalTarget) || cfg.blockedTargets.includes(parsed.conversationTarget)) {
            return { allowed: false, reason: '该目标已被排除在自主联系范围外' };
        }
        if (!this.allowsConversation(parsed.scope, parsed.peerId)) {
            return { allowed: false, reason: '该目标已被 QQ 访问策略禁用' };
        }
        const explicitlyAllowed = cfg.targets.includes(parsed.canonicalTarget) ||
            (Boolean(parsed.mentionOpenId) && cfg.targets.includes(parsed.conversationTarget));
        if (explicitlyAllowed)
            return { allowed: true };
        if (cfg.contactAllKnown) {
            const known = knownSet ?? this.knownTargetSetFromRaw(this.collectRawCandidates());
            if (known.has(parsed.canonicalTarget) || known.has(parsed.conversationTarget)) {
                return { allowed: true };
            }
            return { allowed: false, reason: '该目标尚未有过聊天记录且不在手动允许列表中' };
        }
        return { allowed: false, reason: '自主联系只能发给允许列表里的目标' };
    }
    collectRawCandidates() {
        const map = new Map();
        const allStored = this.state.conversations(this.appId);
        const inactiveGroups = new Set(allStored.filter((c) => c.scope === 'group' && !c.active).map((c) => c.peerId));
        const groupLabelMap = new Map();
        for (const c of this.conversations()) {
            const person = c.scope === 'c2c' ? this.memory.findPersonByOpenId(this.appId, 'c2c', c.peerId) : undefined;
            const fallbackTitle = c.alias || c.title;
            const usePersonName = c.scope === 'c2c' &&
                !c.alias &&
                person?.displayName &&
                (!fallbackTitle || fallbackTitle.startsWith('私聊 ') || fallbackTitle.startsWith('私聊 · '));
            const label = usePersonName
                ? `私聊 · ${person.displayName}`
                : (fallbackTitle || `${c.scope === 'group' ? '群聊' : '私聊'} · ${c.peerId.slice(0, 8)}`);
            if (c.scope === 'group')
                groupLabelMap.set(c.peerId, label);
            map.set(c.target, {
                target: c.target,
                kind: c.scope,
                scope: c.scope,
                peerId: c.peerId,
                ...(person ? { personId: person.id } : {}),
                label,
                active: c.active,
                lastSeenAt: c.lastSeenAt,
                lifeAllowed: false,
                explicitlyBlocked: false,
                explicitlyAllowed: false,
            });
        }
        for (const p of this.memory.listPeople()) {
            for (const id of p.identities ?? []) {
                if (id.scope !== 'c2c')
                    continue;
                if (this.appId && id.appId !== this.appId)
                    continue;
                if (!this.allowsConversation('c2c', id.openId))
                    continue;
                const target = `c2c:${id.openId}`;
                if (!map.has(target)) {
                    map.set(target, {
                        target,
                        kind: 'c2c',
                        scope: 'c2c',
                        peerId: id.openId,
                        personId: p.id,
                        label: `私聊 · ${p.displayName}`,
                        active: true,
                        lastSeenAt: id.lastSeenAt || p.lastSeenAt,
                        lifeAllowed: false,
                        explicitlyBlocked: false,
                        explicitlyAllowed: false,
                    });
                }
            }
        }
        for (const gm of this.memory.listGroupMembers(this.appId || undefined)) {
            if (inactiveGroups.has(gm.groupOpenId))
                continue;
            if (!this.allowsConversation('group', gm.groupOpenId))
                continue;
            const groupTarget = `group:${gm.groupOpenId}`;
            const storedGroup = allStored.find((c) => c.target === groupTarget);
            const groupLabel = groupLabelMap.get(gm.groupOpenId) ||
                storedGroup?.alias ||
                storedGroup?.title ||
                `群聊 · ${gm.groupOpenId.slice(0, 8)}`;
            if (!map.has(groupTarget)) {
                groupLabelMap.set(gm.groupOpenId, groupLabel);
                map.set(groupTarget, {
                    target: groupTarget,
                    kind: 'group',
                    scope: 'group',
                    peerId: gm.groupOpenId,
                    label: groupLabel,
                    active: storedGroup ? storedGroup.active : true,
                    lastSeenAt: gm.lastSeenAt,
                    lifeAllowed: false,
                    explicitlyBlocked: false,
                    explicitlyAllowed: false,
                });
            }
            const mentionTarget = `group:${gm.groupOpenId}@${gm.memberOpenId}`;
            if (!map.has(mentionTarget)) {
                map.set(mentionTarget, {
                    target: mentionTarget,
                    kind: 'group_mention',
                    scope: 'group',
                    peerId: gm.groupOpenId,
                    memberOpenId: gm.memberOpenId,
                    personId: gm.personId,
                    label: `${gm.displayName}（在 ${groupLabel} 中 @TA）`,
                    groupLabel,
                    active: storedGroup ? storedGroup.active : true,
                    lastSeenAt: gm.lastSeenAt,
                    lifeAllowed: false,
                    explicitlyBlocked: false,
                    explicitlyAllowed: false,
                });
            }
        }
        return [...map.values()];
    }
    listContactCandidates() {
        const raw = this.collectRawCandidates();
        const knownSet = this.knownTargetSetFromRaw(raw);
        const cfg = this.state.settings.life;
        return raw
            .map((item) => {
            const parsed = parseContactTarget(item.target);
            const explicitlyBlocked = cfg.blockedTargets.includes(parsed.canonicalTarget) ||
                cfg.blockedTargets.includes(parsed.conversationTarget);
            const explicitlyAllowed = cfg.targets.includes(parsed.canonicalTarget) ||
                (Boolean(parsed.mentionOpenId) && cfg.targets.includes(parsed.conversationTarget));
            const verdict = this.isLifeTargetAllowed(parsed, knownSet);
            return {
                ...item,
                lifeAllowed: verdict.allowed,
                explicitlyBlocked,
                explicitlyAllowed,
            };
        })
            .toSorted((a, b) => b.lastSeenAt - a.lastSeenAt || a.target.localeCompare(b.target));
    }
    contactTargets(agent) {
        const current = this.bindingFor(agent);
        const cfg = this.state.settings;
        const candidates = this.listContactCandidates();
        const existingByTarget = new Map(this.conversations().map((r) => [r.target, r]));
        const baseRecords = [];
        for (const c of candidates) {
            if (c.kind === 'group_mention')
                continue;
            const existing = existingByTarget.get(c.target);
            if (existing) {
                baseRecords.push(existing);
            }
            else if (this.appId) {
                baseRecords.push({
                    key: qqConversationKey(this.appId, c.scope, c.peerId),
                    appId: this.appId,
                    scope: c.scope,
                    peerId: c.peerId,
                    target: c.target,
                    title: c.label,
                    lastSeenAt: c.lastSeenAt,
                    active: c.active,
                });
            }
        }
        const visible = baseRecords.filter((r) => this.isHostAgent(agent) || this.isLifeAgent(agent) || cfg.conversations.allowCrossRead || cfg.conversations.allowCrossSend || r.key === current?.key);
        const mentionsByGroup = new Map();
        for (const c of candidates) {
            if (c.kind !== 'group_mention')
                continue;
            const list = mentionsByGroup.get(c.peerId) ?? [];
            list.push(c);
            mentionsByGroup.set(c.peerId, list);
        }
        return visible.map((r) => {
            let canRead = false;
            let canSend = false;
            let sendBlockedReason;
            try {
                this.readableConversation(agent, r.target);
                canRead = true;
            }
            catch { /* explicit */ }
            try {
                this.targetFor(agent, r.target);
                canSend = true;
            }
            catch (e) {
                sendBlockedReason = e instanceof Error ? e.message : '不可发送';
            }
            const members = r.scope === 'group'
                ? (mentionsByGroup.get(r.peerId) ?? []).slice(0, 30).map((m) => {
                    let memberCanSend = false;
                    let memberReason;
                    try {
                        this.targetFor(agent, m.target);
                        memberCanSend = true;
                    }
                    catch (e) {
                        memberReason = e instanceof Error ? e.message : '不可发送';
                    }
                    return {
                        target: m.target,
                        memberOpenId: m.memberOpenId,
                        displayName: m.label,
                        ...(m.personId ? { personId: m.personId } : {}),
                        canSend: memberCanSend,
                        ...(memberReason ? { sendBlockedReason: memberReason } : {}),
                    };
                })
                : undefined;
            return {
                ...r,
                current: r.key === current?.key,
                canRead,
                canSend,
                ...(sendBlockedReason ? { sendBlockedReason } : {}),
                ...(members?.length ? { members } : {}),
            };
        });
    }
    async resolveApiKey(provider) {
        const cred = await this.ctx.credentials.resolve(keyRef(provider));
        if (!cred)
            throw new Error(`${provider === 'mimo' ? 'MiMo' : 'MiniMax'} 密钥尚未配置`);
        return cred.value;
    }
    async resolveServiceKey(provider) {
        const cred = await this.ctx.credentials.resolve(keyRef(provider));
        if (!cred)
            throw new Error(`${provider === 'cloudflare' ? 'Cloudflare' : 'ApiMart'} 密钥尚未配置`);
        return cred.value;
    }
    async credentialStatus() {
        const providers = Object.keys(CREDENTIAL_NAMES);
        return Object.fromEntries(await Promise.all(providers.map(async (p) => [p, (await this.ctx.credentials.describe(keyRef(p))).configured])));
    }
    async setCredential(provider, value) {
        if (value === null)
            await this.ctx.credentials.unset(keyRef(provider));
        else {
            if (!value.trim() || value.length > 8192)
                throw new Error('密钥长度无效');
            await this.ctx.credentials.set(keyRef(provider), value.trim());
        }
    }
    targetFor(agent, target, kind = 'text') {
        if (agent && typeof agent === 'object' && this.managementAgents.has(agent)) {
            throw new Error('管理界面不能直接发送 QQ 消息');
        }
        const parsed = target !== undefined ? parseContactTarget(target) : undefined;
        if (this.isHostAgent(agent)) {
            if (!parsed) {
                throw new Error('当前定时任务/桌面会话未绑定具体 QQ 聊天，请指定明确的 target（如 c2c:openid、group:openid 或 group:openid@memberOpenId，可先用 qq_conversations 查询）');
            }
            if (!this.appId) {
                throw new Error('QQ 机器人尚未绑定 AppID，请先完成 QQ 机器人配置');
            }
            if (!this.allowsConversation(parsed.scope, parsed.peerId)) {
                throw new Error('该目标已被 QQ 访问策略禁用');
            }
            if (this.state.conversations(this.appId).some((r) => r.target === parsed.conversationTarget && !r.active)) {
                throw new Error('该 QQ 会话已退群或不可接收消息');
            }
            return {
                key: qqConversationKey(this.appId, parsed.scope, parsed.peerId),
                appId: this.appId,
                scope: parsed.scope,
                peerId: parsed.peerId,
                sessionId: agentId(agent),
                ...(parsed.mentionOpenId ? { mentionOpenId: parsed.mentionOpenId } : {}),
            };
        }
        if (!this.isLifeAgent(agent)) {
            const current = this.bindingFor(agent);
            if (!current || current.appId !== this.appId || !this.allowsConversation(current.scope, current.peerId)) {
                throw new Error('当前会话没有可用的 QQ 发送目标');
            }
            if (current.scope === 'group' && this.isGroupSkipped(agent)) {
                throw new Error('本轮群聊已选择沉默，不再发送消息');
            }
            if (parsed && parsed.conversationTarget !== `${current.scope}:${current.peerId}`) {
                if (!this.state.settings.conversations.allowCrossSend) {
                    throw new Error('跨会话发送未开启');
                }
                const candidate = this.listContactCandidates().find((c) => c.target === parsed.conversationTarget && c.kind !== 'group_mention');
                const stored = this.conversations().find((v) => v.target === parsed.conversationTarget);
                const dest = stored ?? (candidate
                    ? {
                        key: qqConversationKey(this.appId, candidate.scope, candidate.peerId),
                        appId: this.appId,
                        scope: candidate.scope,
                        peerId: candidate.peerId,
                        target: candidate.target,
                        title: candidate.label,
                        lastSeenAt: candidate.lastSeenAt,
                        active: candidate.active,
                    }
                    : undefined);
                if (!dest)
                    throw new Error('未知 QQ 会话，请先用 qq_conversations 查询真实 target');
                if (!dest.active)
                    throw new Error('该 QQ 会话已退群或不可接收消息');
                return {
                    ...dest,
                    sessionId: dest.sessionId ?? '',
                    ...(parsed.mentionOpenId ? { mentionOpenId: parsed.mentionOpenId } : {}),
                };
            }
            if (this.state.conversations(this.appId).some((r) => r.target === `${current.scope}:${current.peerId}` && !r.active)) {
                throw new Error('该 QQ 会话已退群或不可接收消息');
            }
            return {
                ...current,
                ...(parsed?.mentionOpenId ? { mentionOpenId: parsed.mentionOpenId } : {}),
            };
        }
        const cfg = this.state.settings.life;
        if (!cfg.enabled || !cfg.allowContact)
            throw new Error('自主主动联系尚未开启');
        if (!parsed)
            throw new Error('自主联系需要指定明确的发送目标 (c2c:openid / group:openid / group:openid@memberOpenId)');
        const verdict = this.isLifeTargetAllowed(parsed);
        if (!verdict.allowed) {
            throw new Error(verdict.reason || '自主联系只能发给允许列表里的目标');
        }
        if (kind === 'speech' && !cfg.allowSpeech)
            throw new Error('自主生活未开启发语音权限');
        if (kind === 'memes' && !cfg.allowMemes)
            throw new Error('自主生活未开启发表情权限');
        if (quietNow(cfg.quietStart, cfg.quietEnd, cfg.timeZone))
            throw new Error('当前处于安静时段');
        const life = this.state.life;
        if (life.contactDay === dayInZone(cfg.timeZone) && life.contactCount >= cfg.dailyContactLimit) {
            throw new Error('今日自主联系次数已达上限');
        }
        return {
            key: qqConversationKey(this.appId, parsed.scope, parsed.peerId),
            appId: this.appId,
            scope: parsed.scope,
            peerId: parsed.peerId,
            sessionId: agentId(agent),
            ...(parsed.mentionOpenId ? { mentionOpenId: parsed.mentionOpenId } : {}),
        };
    }
    validateSendTarget(agent, target, kind) {
        if (target !== undefined)
            parseContactTarget(target);
        this.requestContext(agent)?.controller.signal.throwIfAborted();
        this.targetFor(agent, target, kind);
    }
    deliverySignal(agent, signal) {
        const req = this.requestContext(agent);
        return req ? AbortSignal.any([signal, req.controller.signal]) : signal;
    }
    async effect(agent, target, kind, payload, run, requestKey, contactKey) {
        const call = this.calls.getStore();
        const id = digest(`${agentId(agent)}:${requestKey ?? call?.id ?? randomUUID()}:${target.key}:${kind}:${payload}`);
        const prior = this.state.effect(id);
        if (prior?.status === 'succeeded')
            return { ...prior.result, reused: true };
        if (prior)
            throw new Error('本次发送已有未确认记录，请先核实再试');
        await this.state.putEffect(id, { status: 'pending', kind, target: target.key, createdAt: Date.now() });
        try {
            const result = await run();
            await this.state.putEffect(id, { status: 'succeeded', kind, target: target.key, createdAt: Date.now(), result });
            if (this.isLifeAgent(agent)) {
                const contactTargetKey = contactKey ?? `${target.scope}:${target.peerId}`;
                await this.state.updateLife((current) => {
                    const day = dayInZone(this.state.settings.life.timeZone);
                    return {
                        ...current,
                        contactDay: day,
                        contactCount: (current.contactDay === day ? current.contactCount : 0) + 1,
                        contacts: { ...current.contacts, [contactTargetKey]: Date.now() },
                    };
                });
            }
            return result;
        }
        catch (err) {
            await this.state.putEffect(id, {
                status: 'unknown',
                kind,
                target: target.key,
                createdAt: Date.now(),
                error: err instanceof Error ? err.message : String(err),
            });
            throw new Error('QQ 发送结果未确认，未自动重试');
        }
    }
    serialSend(run) {
        const task = this.sendChain.then(run);
        this.sendChain = task.catch(() => { });
        return task;
    }
    recordProactiveDelivery(agent, route, mediaKind, summary) {
        const isLife = this.isLifeAgent(agent);
        const isHost = this.isHostAgent(agent);
        const binding = this.bindingFor(agent);
        const isManagement = typeof agent === 'object' && agent !== null && this.managementAgents.has(agent);
        const isCrossChat = !!binding && `${binding.scope}:${binding.peerId}` !== `${route.scope}:${route.peerId}`;
        if (!isLife && !isCrossChat && !isManagement && !isHost)
            return;
        const cleanSummary = summary.trim().slice(0, 2000);
        if (!cleanSummary)
            return;
        const sourceKind = isLife ? 'life' : isCrossChat ? 'cross-chat' : 'system';
        const rec = this.memory.recordProactiveMessage({
            conversationKey: route.key,
            scope: route.scope,
            peerId: route.peerId,
            sourceKind,
            mediaKind,
            content: cleanSummary,
        });
        const storedConv = this.conversations().find((c) => c.key === route.key || c.target === `${route.scope}:${route.peerId}`);
        const conversationLabel = storedConv?.alias ||
            storedConv?.title ||
            `${route.scope === 'group' ? '群聊' : '私聊'} · ${route.peerId.slice(0, 8)}`;
        this.memory.recordTurn({
            conversationKey: route.key,
            conversationLabel,
            scope: route.scope,
            peerId: route.peerId,
            speakerPersonIds: [],
            speakerName: this.state.identity.name,
            userText: isLife ? '(自主生活主动发消息)' : isHost ? '(定时任务/桌面会话主动发消息)' : '(跨会话主动发消息)',
            assistantText: cleanSummary,
            mood: this.state.identity.mood,
            occurredAt: rec.sentAt,
        });
        this.gateway?.onProactiveSent?.(route.scope, route.peerId, cleanSummary, rec.id);
    }
    sendText(agent, text, target, signal, opts) {
        this.requireWritable();
        signal = this.deliverySignal(agent, signal);
        const requestKey = this.requestKeyFor(agent);
        const requestHandle = this.requestContext(agent)?.handle;
        return this.serialSend(async () => {
            signal.throwIfAborted();
            const cleanedText = stripBubbleDelimiters(text);
            if (!text.trim() || text.length > 4500 || !cleanedText || cleanedText.length > 4500) {
                throw new Error('文字须在 1 到 4500 字之间');
            }
            const optMention = opts?.mentionOpenId?.trim();
            if (optMention && /[\s:@<>]/.test(optMention)) {
                throw new Error('要 @ 的成员 OpenID 格式无效');
            }
            const effectiveTarget = optMention && target?.trim().startsWith('group:') && !target.includes('@')
                ? `${target.trim()}@${optMention}`
                : target;
            const route = this.targetFor(agent, effectiveTarget, 'text');
            if (!this.gateway)
                throw new Error('QQ 网关尚未连接');
            const mentionOpenId = optMention || route.mentionOpenId;
            if (mentionOpenId && route.scope !== 'group') {
                throw new Error('仅群聊消息支持 @ 指定成员');
            }
            const actualTarget = `${route.scope}:${route.peerId}`;
            const canonicalTarget = mentionOpenId ? `group:${route.peerId}@${mentionOpenId}` : actualTarget;
            const outboundText = mentionOpenId
                ? (cleanedText.includes(`<@${mentionOpenId}>`) || cleanedText.includes(`<@!${mentionOpenId}>`)
                    ? cleanedText
                    : `<@${mentionOpenId}> ${cleanedText}`)
                : cleanedText;
            const binding = this.bindingFor(agent);
            const isCurrentChat = !!binding && actualTarget === `${binding.scope}:${binding.peerId}`;
            if (isCurrentChat && this.hasDeliveredText(agent, outboundText)) {
                this.noteCurrentChatToolText(agent, outboundText, requestHandle);
                return {
                    status: 'already_sent',
                    reused: true,
                    target: canonicalTarget,
                    note: '已发送到当前聊天，本轮无需再重复输出回复文字',
                };
            }
            const result = await this.effect(agent, route, 'text', `${canonicalTarget}:${outboundText.trim().replaceAll('\r\n', '\n')}`, async () => {
                signal.throwIfAborted();
                const receipt = await this.gateway.sender.sendMarkdown({ scope: route.scope, targetId: route.peerId }, outboundText);
                const messageId = receipt?.id;
                return {
                    status: 'accepted',
                    target: canonicalTarget,
                    ...(mentionOpenId ? { mentionOpenId } : {}),
                    ...(messageId ? { messageId } : {}),
                };
            }, requestKey, canonicalTarget);
            this.noteReplyDelivered(agent, actualTarget, outboundText, requestHandle);
            if (isCurrentChat) {
                this.noteCurrentChatToolText(agent, outboundText, requestHandle);
                if (result.reused !== true) {
                    const sentMsgId = typeof result.messageId === 'string' ? result.messageId : undefined;
                    this.gateway?.onCurrentChatToolSent?.(route.scope, route.peerId, outboundText, sentMsgId);
                }
            }
            if (result.reused !== true) {
                this.recordProactiveDelivery(agent, route, 'text', outboundText);
            }
            return isCurrentChat
                ? { ...result, note: '已发送到当前聊天，本轮无需再重复输出回复文字' }
                : result;
        });
    }
    async sendFile(agent, absolutePath, target, signal, opts) {
        this.requireWritable();
        this.validateSendTarget(agent, target, 'file');
        signal = this.deliverySignal(agent, signal);
        const requestKey = this.requestKeyFor(agent);
        const req = this.requestContext(agent);
        return this.serialSend(async () => {
            signal.throwIfAborted();
            const real = realpathSync(absolutePath);
            const authority = this.authorityFor(agent);
            const hasFullAccess = this.isHostAgent(agent) ||
                this.isLifeFullAccess(agent) ||
                (!!authority?.administrator && !!authority.senderId && this.isAdministrator(authority.senderId));
            if (!hasFullAccess) {
                const allowedRoots = [
                    ...this.publicFileRoots(),
                    this.taskFiles.artifactsDir,
                    ...this.fileRoots,
                ].map((r) => {
                    try {
                        return realpathSync(r);
                    }
                    catch {
                        return resolve(r);
                    }
                });
                const inputAllowed = this.allowedInputFiles(agent).some((p) => {
                    try {
                        return realpathSync(p) === real;
                    }
                    catch {
                        return false;
                    }
                });
                if (!inputAllowed && !allowedRoots.some((r) => withinPath(real, r))) {
                    throw new Error('文件不在公共素材、当前输入或允许的工作目录内');
                }
            }
            const ext = extname(real).toLowerCase();
            const kind = ['.wav', '.mp3', '.ogg', '.aac', '.silk', '.amr'].includes(ext)
                ? 'speech'
                : ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'].includes(ext)
                    ? 'memes'
                    : 'file';
            const route = this.targetFor(agent, target, kind);
            const info = await stat(real);
            if (!info.isFile() || info.size > 30 * 1024 * 1024)
                throw new Error('文件无效或超过 30 MiB');
            const contentHash = digest(await readFile(real));
            signal.throwIfAborted();
            if (!this.gateway)
                throw new Error('QQ 网关尚未连接');
            const receipt = await this.effect(agent, route, kind, requestKey ? contentHash : `${real}:${info.size}:${info.mtimeMs}`, async () => {
                signal.throwIfAborted();
                const res = await this.gateway.sendMediaFile({ scope: route.scope, targetId: route.peerId }, real, signal);
                if (res.outcome !== 'sent')
                    throw new Error(res.error || '发送未确认');
                return {
                    status: 'accepted',
                    fileName: basename(real),
                    target: `${route.scope}:${route.peerId}`,
                    ...res,
                };
            }, requestKey);
            req?.deliveredFiles.add(contentHash);
            if (receipt.reused !== true) {
                const mediaKind = opts?.mediaKind ??
                    (kind === 'speech' ? 'speech' : kind === 'memes' ? 'image' : 'file');
                const summary = opts?.summary?.trim() ||
                    (mediaKind === 'speech'
                        ? `[语音消息: ${basename(real)}]`
                        : mediaKind === 'meme'
                            ? `[表情包: ${basename(real)}]`
                            : mediaKind === 'image'
                                ? `[图片: ${basename(real)}]`
                                : `[文件: ${basename(real)}]`);
                this.recordProactiveDelivery(agent, route, mediaKind, summary);
            }
            return receipt;
        });
    }
    install() {
        const ctx = this.ctx;
        if (typeof ctx.tools.guard !== 'function') {
            throw new Error('当前 DSH 版本缺少 tools.guard');
        }
        const track = (dispose) => {
            if (typeof dispose === 'function')
                this.installDisposers.push(dispose);
        };
        track(ctx.tools.guard((exec) => {
            if (this.unavailable)
                return undefined;
            if (!this.isLifeAgent(exec.agent) && !this.bindingFor(exec.agent) && !this.delegation.has(exec.agent)) {
                return undefined;
            }
            return this.denialFor(exec.agent, exec.name, exec.arguments, exec.signal);
        }));
        track(ctx.on('tools/execute', (async (exec, next) => this.calls.run({
            id: String(exec.callId),
            name: exec.name,
            actor: agentId(exec.agent),
            request: this.requests.get(agentId(exec.agent)),
        }, async () => {
            if (this.unavailable)
                return next();
            const managed = this.isLifeAgent(exec.agent) || !!this.bindingFor(exec.agent) || this.delegation.has(exec.agent);
            if (!managed)
                return next();
            const owner = this.delegation.owner(exec.agent) ?? exec.agent;
            const req = this.requestContext(owner);
            const lifeLease = this.isLifeAgent(owner) ? this.lifeLeases.get(agentId(owner)) : undefined;
            const reqSignal = this.delegation.signal(exec.agent) ?? req?.controller.signal ?? lifeLease?.signal;
            if (reqSignal)
                exec.signal = AbortSignal.any([exec.signal, reqSignal]);
            return this.delegation.run(exec.agent, exec.name, exec.arguments, async () => {
                const admin = this.authorityFor(exec.agent);
                const hasFullFileAccess = this.isLifeFullAccess(exec.agent) ||
                    (!!admin?.administrator && !!admin.senderId && this.isAdministrator(admin.senderId));
                if (this.taskFiles.handles(exec.name) && !hasFullFileAccess) {
                    const writable = ['write', 'edit', 'working_directory'].includes(exec.name);
                    const op = new AbortController();
                    const finish = writable ? this.beginWriteOperation(op) : undefined;
                    try {
                        const signal = AbortSignal.any([exec.signal, op.signal]);
                        const value = await this.taskFiles.execute(exec.agent, exec.name, exec.arguments, signal);
                        signal.throwIfAborted();
                        return { isError: false, value: toLosslessJson(value), content: [] };
                    }
                    finally {
                        finish?.();
                    }
                }
                const result = await next();
                return exec.name === 'list_agents' ? this.delegation.filterList(exec.agent, result) : result;
            }, exec.signal);
        })), { global: true }));
        track(ctx.on('agent/created', ({ agent }) => {
            if (this.unavailable)
                return undefined;
            this.delegation.created(agent);
            return undefined;
        }, { global: true }));
        track(ctx.on('agent/disposed', ({ agent }) => {
            this.detachAgent(agent);
            this.delegation.disposed(agent);
            this.lifeLeases.delete(agentId(agent));
        }, { global: true }));
        track(ctx.on('agent/turn-stopping', async ({ agent }) => {
            if (this.unavailable)
                return;
            if (this.isLifeAgent(agent)) {
                const lease = this.lifeLeases.get(agentId(agent));
                this.lifeLeases.delete(agentId(agent));
                await this.delegation.revoke(agent, lease?.handle);
            }
        }, { global: true }));
        track(ctx.on('agent/pre-step', async (payload, next) => {
            const agent = payload.agent;
            if (this.unavailable) {
                this.detachAgent(agent);
                return next();
            }
            if (this.isLifeAgent(agent) || this.bindingFor(agent) || this.delegation.has(agent)) {
                if (this.delegation.has(agent) && !this.delegation.owner(agent)) {
                    throw new Error('父请求已结束，子任务不能继续执行');
                }
                if (this.isLifeAgent(agent)) {
                    const id = agentId(agent);
                    const handle = this.requestKeyFor(agent) ?? `life:${id}`;
                    const prev = this.lifeLeases.get(id);
                    if (!prev || prev.handle !== handle || prev.signal.aborted) {
                        this.lifeLeases.set(id, { handle, signal: payload.signal });
                    }
                }
                const defaultMode = this.isLifeAgent(agent) && this.state.settings.life.fullAccess
                    ? 'danger-full-access'
                    : this.state.settings.security.defaultPermissionMode;
                ensureSessionPermissionMode(this.ctx, agent, defaultMode);
                if (agent.ctx)
                    this.composeAgent(agent.ctx, agent);
                await this.waitForMaintenance(payload.signal);
            }
            else if (this.isHostAgent(agent) &&
                this.isScheduledAgent(agent, payload.messages)) {
                ensureSessionPermissionMode(this.ctx, agent, this.state.settings.security.defaultPermissionMode);
                await this.waitForMaintenance(payload.signal);
            }
            const decision = await next();
            if (!this.unavailable &&
                this.isHostAgent(agent) &&
                decision.kind === 'enter' &&
                decision.messages.some((m) => m.source?.kind === 'schedule')) {
                ensureSessionPermissionMode(this.ctx, agent, this.state.settings.security.defaultPermissionMode);
            }
            if (!this.unavailable && this.bindingFor(agent) && !this.isLifeAgent(agent) && decision.kind === 'enter') {
                const req = this.requestContext(agent);
                const messages = decision.messages.filter((message) => {
                    const source = message.source;
                    if (source.kind !== 'subagent-settled' && source.kind !== 'agent-message')
                        return true;
                    return (!!req &&
                        !req.controller.signal.aborted &&
                        typeof source.senderSessionId === 'string' &&
                        !this.delegation.denial(agent, 'interrupt_agent', { agent_id: source.senderSessionId }, payload.signal));
                });
                if (messages.length !== decision.messages.length) {
                    return messages.length ? { ...decision, messages } : { kind: 'reject' };
                }
            }
            return decision;
        }, { global: true }));
    }
}
//# sourceMappingURL=runtime.js.map
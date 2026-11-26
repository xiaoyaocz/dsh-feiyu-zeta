import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import { ensureSessionPermissionMode } from "../core/session-permissions.js";
import { registerJsonTool } from "../shared/tool-output.js";
function readAgentEvents(agent) {
    return agent.session.snapshotEvents?.() ?? agent.session.events ?? [];
}
function extractLastAssistantText(agent, afterIndex = 0) {
    const events = readAgentEvents(agent);
    for (let i = events.length - 1; i >= Math.max(0, afterIndex); i -= 1) {
        const ev = events[i];
        if (ev.type !== 'assistant/message')
            continue;
        const content = (ev.data?.message ?? ev.message)?.content;
        if (!Array.isArray(content))
            continue;
        const text = content
            .filter((b) => b.type === 'text' && b.text)
            .map((b) => b.text)
            .join('\n')
            .trim();
        if (text)
            return text;
    }
    return '';
}
function extractTurnError(agent, afterIndex = 0) {
    const events = readAgentEvents(agent);
    for (let i = events.length - 1; i >= Math.max(0, afterIndex); i -= 1) {
        const ev = events[i];
        if (ev.type !== 'turn/end')
            continue;
        const reason = ev.data?.reason;
        if (!reason || reason.kind === 'stop' || reason.kind === 'end' || reason.kind === 'completed' || reason.kind === 'done') {
            return undefined;
        }
        if (reason.kind === 'cancelled' || reason.kind === 'abort')
            return '自主生活任务已被取消';
        return reason.error?.message || reason.failure?.message || reason.message || `自主生活回合异常结束 (${reason.kind || 'unknown'})`;
    }
    return undefined;
}
export class LifeCoordinator {
    options;
    handle;
    wakeTimer;
    running = false;
    disposed = false;
    activeRun;
    constructor(options) {
        this.options = options;
        this.options.runtime.lifeContextProvider = () => {
            if (this.disposed || this.options.runtime.disposed || this.options.runtime.state.closed) {
                return undefined;
            }
            const life = this.options.runtime.state.life;
            const cfg = this.options.runtime.state.settings.life;
            const candidates = this.options.runtime.listContactCandidates();
            const readableList = candidates
                .filter((c) => c.kind !== 'group_mention' && (cfg.readAllKnown || cfg.readTargets.includes(c.target)))
                .slice(0, 12)
                .map((c) => `${c.label} (${c.target})`);
            const contactList = cfg.allowContact
                ? candidates
                    .filter((c) => c.lifeAllowed)
                    .slice(0, 16)
                    .map((c) => `${c.label} (${c.target})`)
                : [];
            return {
                focus: life.focus,
                summary: life.summary,
                nextWakeAt: life.nextWakeAt,
                nextWakeReason: life.nextWakeReason,
                readableSummary: readableList.join('、') || '暂无已聊过的会话',
                contactableSummary: !cfg.allowContact ? '已关闭' : (contactList.join('、') || '暂无已聊过的可联系对象'),
            };
        };
    }
    registerTools() {
        registerJsonTool(this.options.ctx, {
            name: 'life_update',
            description: '记录这轮自主生活真实做了什么、心里在想什么，供下次醒来延续。',
            parameters: {
                type: 'object',
                properties: {
                    focus: { type: 'string', description: '当前关注的事（15字以内）' },
                    summary: { type: 'string', description: '这轮活动的简短随记' },
                    mood: { type: 'string', description: '可选：顺手更新心情' },
                },
                required: ['summary'],
            },
            execute: async (args) => {
                const life = await this.options.runtime.state.updateLife((cur) => ({
                    ...cur,
                    focus: args.focus !== undefined ? args.focus.trim().slice(0, 80) : cur.focus,
                    summary: args.summary.trim().slice(0, 1200),
                }));
                if (args.mood) {
                    await this.options.runtime.state.setMoodQuietly({ mood: args.mood, currentFocus: args.focus });
                }
                return { ok: true, life };
            },
        });
        registerJsonTool(this.options.ctx, {
            name: 'life_plan_next',
            description: '在自主生活回合结束时决定下次什么时候醒来继续活动（或 rest=true 先休息，等待配置节奏再醒）。',
            parameters: {
                type: 'object',
                properties: {
                    afterMinutes: { type: 'number', description: '多少分钟后醒来' },
                    reason: { type: 'string', description: '下次醒来想继续做什么' },
                    rest: { type: 'boolean', description: 'true 表示暂不指定特别安排，按默认节奏休息' },
                },
            },
            execute: async (args) => {
                const cfg = this.options.runtime.state.settings.life;
                const mins = args.rest
                    ? cfg.defaultMinutes
                    : Math.min(cfg.maxMinutes, Math.max(cfg.minIntervalMinutes, Math.round(args.afterMinutes || cfg.defaultMinutes)));
                const nextWakeAt = Date.now() + mins * 60_000;
                const reason = args.reason?.trim() || (args.rest ? '自然休息后再看看世界' : '继续之前的想法');
                await this.options.runtime.state.updateLife((cur) => ({
                    ...cur,
                    nextWakeAt,
                    nextWakeReason: reason,
                }));
                await this.scheduleNextWake(mins * 60, reason);
                return { ok: true, nextWakeAt, minutes: mins, reason };
            },
        });
    }
    start() {
        const saved = this.options.runtime.state.life;
        if (saved.status === 'error' && saved.error?.includes('(completed)')) {
            void this.options.runtime.state.updateLife((cur) => cur.error?.includes('(completed)') ? { ...cur, status: 'idle', error: undefined } : cur).catch(() => { });
        }
        const cfg = this.options.runtime.state.settings.life;
        if (!cfg.enabled)
            return;
        if (saved.nextWakeAt && saved.nextWakeAt > Date.now()) {
            const delaySec = Math.max(10, Math.round((saved.nextWakeAt - Date.now()) / 1000));
            this.armLocalTimer(delaySec * 1000, saved.nextWakeReason || '继续自主生活');
        }
        else {
            this.armLocalTimer(cfg.defaultMinutes * 60_000, '日常自由活动');
        }
    }
    status() {
        const life = this.options.runtime.state.life;
        const cfg = this.options.runtime.state.settings.life;
        return {
            enabled: cfg.enabled,
            running: this.running,
            status: this.running ? 'running' : life.status,
            sessionId: life.sessionId,
            focus: life.focus,
            summary: life.summary,
            error: life.error,
            lastRunAt: life.lastRunAt,
            lastFinishedAt: life.lastFinishedAt,
            nextWakeAt: life.nextWakeAt,
            nextWakeReason: life.nextWakeReason,
            contactCount: life.contactCount,
            contactDay: life.contactDay,
        };
    }
    async wakeNow(reason = '自然醒来看看', opts = {}) {
        if (this.disposed || this.options.runtime.disposed || this.options.runtime.state.closed) {
            return { started: false, reason: '已停止' };
        }
        if (!this.options.runtime.state.settings.life.enabled)
            return { started: false, reason: '自主生活未启用' };
        if (this.running)
            return { started: false, reason: '正在运行中' };
        this.running = true;
        const runId = randomUUID().slice(0, 8);
        let agent;
        let seqBefore = 0;
        try {
            await this.options.runtime.waitForMaintenance();
            agent = await this.ensureLifeAgent();
            await this.options.runtime.state.updateLife((cur) => ({
                ...cur,
                sessionId: agent.session.id,
                claimedRunId: runId,
                runId,
                status: 'running',
                lastRunAt: Date.now(),
                error: undefined,
            }));
            seqBefore = readAgentEvents(agent).length;
            const promptText = [
                `你刚自己醒来（缘由：${reason}）。`,
                '这是你自己的自由时间，请自然地去看看感兴趣的事、整理记忆或写写随记；',
                '不要因为完成任务而发消息，只有在真的有合适的话想说时才联系聊过的朋友或群（可用 qq_conversations 查看全部聊过的私聊/群聊及群成员，在群里 @ 某人可直接用 target="group:<群ID>@<成员ID>" 或 mentionOpenId）；最后记得调用 life_update 与 life_plan_next。',
            ].join('\n');
            agent.followup(createUserMessage({
                content: [{ type: 'text', text: promptText }],
                source: { kind: 'companion-life' },
            }));
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.options.logger.warn(`[life] 启动自主生活失败: ${msg}`);
            if (this.handle) {
                await this.handle.dispose().catch(() => { });
                this.handle = undefined;
            }
            this.running = false;
            await this.options.runtime.state.updateLife((cur) => ({
                ...cur,
                status: 'error',
                error: msg,
                lastFinishedAt: Date.now(),
                claimedRunId: undefined,
            })).catch(() => { });
            return { started: false, reason: msg };
        }
        const finishRun = (async () => {
            try {
                await agent.whenIdle();
                if (this.disposed || this.options.runtime.disposed || this.options.runtime.state.closed) {
                    return '已停止';
                }
                const turnError = extractTurnError(agent, seqBefore);
                if (turnError) {
                    this.options.logger.warn(`[life] 自主生活执行失败: ${turnError}`);
                    await this.options.runtime.state.updateLife((cur) => ({
                        ...cur,
                        status: 'error',
                        error: turnError,
                        lastFinishedAt: Date.now(),
                        claimedRunId: undefined,
                    })).catch(() => { });
                    if (this.handle) {
                        await this.handle.dispose().catch(() => { });
                        this.handle = undefined;
                    }
                    return turnError;
                }
                const replyText = extractLastAssistantText(agent, seqBefore);
                const currentSummary = this.options.runtime.state.life.summary;
                const finalSummary = currentSummary || replyText.slice(0, 600) || '刚醒来休息了一下';
                await this.options.runtime.state.updateLife((cur) => ({
                    ...cur,
                    status: 'idle',
                    error: undefined,
                    lastFinishedAt: Date.now(),
                    claimedRunId: undefined,
                    summary: cur.summary || finalSummary,
                })).catch(() => { });
                if (finalSummary) {
                    this.options.runtime.memory.recordTurn({
                        conversationKey: 'self:life',
                        conversationLabel: '自主生活',
                        scope: 'life',
                        peerId: 'life',
                        speakerPersonIds: [],
                        speakerName: this.options.runtime.state.identity.name,
                        userText: reason,
                        assistantText: finalSummary,
                        mood: this.options.runtime.state.identity.mood,
                        sourceSessionId: agent.session.id,
                        occurredAt: Date.now(),
                    });
                    this.options.runtime.distiller?.schedule('self:life');
                }
                return undefined;
            }
            catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                if (this.disposed || this.options.runtime.disposed || this.options.runtime.state.closed) {
                    return msg;
                }
                this.options.logger.warn(`[life] 自主生活执行异常: ${msg}`);
                if (this.handle) {
                    await this.handle.dispose().catch(() => { });
                    this.handle = undefined;
                }
                await this.options.runtime.state.updateLife((cur) => ({
                    ...cur,
                    status: 'error',
                    error: msg,
                    lastFinishedAt: Date.now(),
                    claimedRunId: undefined,
                })).catch(() => { });
                return msg;
            }
            finally {
                this.running = false;
                this.activeRun = undefined;
            }
        })();
        this.activeRun = finishRun;
        if (opts.wait === false) {
            void finishRun;
            return { started: true, sessionId: agent.session.id };
        }
        const turnErr = await finishRun;
        return turnErr
            ? { started: false, reason: turnErr, sessionId: agent.session.id }
            : { started: true, sessionId: agent.session.id };
    }
    cancel() {
        if (this.wakeTimer) {
            clearTimeout(this.wakeTimer);
            this.wakeTimer = undefined;
        }
        if (this.handle) {
            this.handle.agent.cancel({ kind: 'user' });
        }
    }
    async alignAgentModel(agent, route) {
        if (agent.status !== 'idle')
            return;
        const ctrl = this.options.ctx.sessionController;
        await ctrl?.selectModel({
            sessionId: SessionId(agent.session.id),
            provider: route.provider,
            model: route.model,
            ...(route.reasoningEffort ? { reasoningEffort: route.reasoningEffort } : {}),
        }).catch(() => { });
    }
    async ensureLifeAgent() {
        mkdirSync(this.options.runtime.taskFiles.artifactsDir, { recursive: true });
        const presetCfg = this.options.runtime.state.settings.life;
        const targetMode = presetCfg.fullAccess
            ? 'danger-full-access'
            : this.options.runtime.state.settings.security.defaultPermissionMode;
        const route = this.options.resolveModel
            ? await this.options.resolveModel({
                provider: presetCfg.provider,
                model: presetCfg.model,
                ...(presetCfg.reasoningEffort ? { reasoningEffort: presetCfg.reasoningEffort } : {}),
            })
            : presetCfg.provider && presetCfg.model
                ? {
                    provider: presetCfg.provider,
                    model: presetCfg.model,
                    ...(presetCfg.reasoningEffort ? { reasoningEffort: presetCfg.reasoningEffort } : {}),
                }
                : undefined;
        if (!route?.provider || !route?.model) {
            throw new Error('未找到可用的对话模型，请先在 DSH 模型设置或下方下拉框中选择模型');
        }
        const agentOptions = {
            provider: route.provider,
            model: route.model,
            ...(route.reasoningEffort ? { reasoningEffort: ReasoningEffortId(route.reasoningEffort) } : {}),
        };
        const registry = this.options.ctx.get('agents');
        if (this.handle) {
            const stillAlive = registry.get?.(this.handle.agent.session.id);
            if (stillAlive) {
                ensureSessionPermissionMode(this.options.ctx, stillAlive, targetMode);
                await this.alignAgentModel(stillAlive, route);
                return stillAlive;
            }
            this.handle = undefined;
        }
        const existingId = this.options.runtime.state.life.sessionId;
        const comp = await this.options.composeSetup(presetCfg.preset);
        const wrapSetup = async (agentCtx, agent) => {
            if (comp.setup)
                await comp.setup(agentCtx, agent);
            this.options.runtime.composeAgent(agentCtx, agent);
        };
        if (existingId) {
            const live = registry.get?.(existingId);
            if (live) {
                if (live.ctx)
                    this.options.runtime.composeAgent(live.ctx, live);
                this.handle = { agent: live, dispose: async () => { } };
                ensureSessionPermissionMode(this.options.ctx, live, targetMode);
                await this.alignAgentModel(live, route);
                return live;
            }
            try {
                const resumed = await registry.resume({
                    resumeSessionId: SessionId(existingId),
                    setup: wrapSetup,
                    agentOptions,
                });
                this.handle = resumed;
                ensureSessionPermissionMode(this.options.ctx, resumed.agent, targetMode);
                await this.alignAgentModel(resumed.agent, route);
                return resumed.agent;
            }
            catch (err) {
                this.options.logger.warn(`[life] 恢复旧自主生活会话失败 (${existingId})，将创建新会话: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        const newId = SessionId(`life-${randomUUID()}`);
        const lifeCwd = presetCfg.fullAccess
            ? (this.options.getCwd?.()?.trim() || process.cwd())
            : this.options.runtime.taskFiles.artifactsDir;
        const created = await registry.create({
            sessionId: newId,
            meta: {
                cwd: lifeCwd,
                ...(comp.agentPreset ? { agentPreset: comp.agentPreset } : {}),
            },
            agentOptions,
            setup: wrapSetup,
        });
        this.handle = created;
        ensureSessionPermissionMode(this.options.ctx, created.agent, targetMode);
        await this.alignAgentModel(created.agent, route);
        await this.options.runtime.state.updateLife((cur) => ({ ...cur, sessionId: created.agent.session.id }));
        return created.agent;
    }
    armLocalTimer(delayMs, reason) {
        if (this.wakeTimer)
            clearTimeout(this.wakeTimer);
        if (this.disposed)
            return;
        this.wakeTimer = setTimeout(() => {
            this.wakeTimer = undefined;
            void this.wakeNow(reason);
        }, Math.max(5_000, delayMs));
        this.wakeTimer.unref?.();
    }
    async scheduleNextWake(afterSeconds, reason) {
        this.armLocalTimer(afterSeconds * 1000, reason);
        let schedule;
        try {
            schedule = this.options.ctx.get('schedule');
        }
        catch {
            schedule = undefined;
        }
        const sessionId = this.options.runtime.state.life.sessionId;
        if (schedule?.create && sessionId) {
            await schedule.create(sessionId, {
                title: `自主生活：${reason.slice(0, 40)}`,
                prompt: `自然醒来继续：${reason}`,
                after_seconds: Math.max(60, Math.round(afterSeconds)),
            }).catch(() => { });
        }
    }
    async resetRuntimeState() {
        this.cancel();
        await this.handle?.dispose().catch(() => { });
        this.handle = undefined;
        const previousSessionId = this.options.runtime.state.life.sessionId;
        const cfg = this.options.runtime.state.settings.life;
        await this.options.runtime.state.updateLife(() => ({
            nextWakeAt: undefined,
            nextWakeReason: '',
            planRevision: 0,
            runId: undefined,
            claimedRunId: undefined,
            runDay: '',
            runCount: 0,
            planningInitialized: false,
            sessionId: undefined,
            scheduleId: undefined,
            lastRunAt: 0,
            lastFinishedAt: 0,
            status: cfg.enabled ? 'idle' : 'disabled',
            summary: '',
            focus: '',
            error: undefined,
            contactDay: '',
            contactCount: 0,
            contacts: {},
        }));
        if (cfg.enabled && !this.disposed) {
            this.start();
        }
        return { ...(previousSessionId ? { previousSessionId } : {}) };
    }
    async dispose() {
        this.disposed = true;
        this.cancel();
        const waitBounded = async (promise) => {
            if (!promise)
                return;
            let timer;
            try {
                await Promise.race([
                    promise.catch(() => { }),
                    new Promise((resolve) => {
                        timer = setTimeout(resolve, 2500);
                        timer.unref?.();
                    }),
                ]);
            }
            finally {
                if (timer)
                    clearTimeout(timer);
            }
        };
        await waitBounded(this.activeRun);
        if (this.handle?.agent.status === 'running') {
            await waitBounded(this.handle.agent.whenIdle());
        }
        await this.handle?.dispose().catch(() => { });
        this.handle = undefined;
    }
}
//# sourceMappingURL=life.js.map
import { createHash, randomUUID } from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import type {} from '@deepseek-ai/dsh-api-session-controller';
import type { ImQQBotConfig } from '../config.ts';
import type { ChatScope, Logger, ReplyTarget } from '../types.ts';
import { IdleEvictor } from './idle-evictor.ts';
import { ModelResolver, type ModelEntry, type ModelRoute } from './model-resolver.ts';
import { ensureSessionPermissionMode, type SessionPermissionMode } from './session-permissions.ts';
import type {
  AgentPresetsLike,
  CompactOutcome,
  CompactionServiceLike,
  DshAgent,
  DshAgentHandle,
  DshAgentRegistry,
  PresetComposition,
  PresetEntry,
  PresetSwitchOutcome,
  SessionEventLike,
  SessionRecord,
  SessionStatus,
  TokenUsageStats,
} from './session-types.ts';
import type { QuestionChannel } from '../qq/interactions.ts';
import type { ApprovalChannel } from '../qq/interactions.ts';

const COMPACTION_ERROR_HINTS: Record<string, string> = {
  busy: '压缩服务忙，请稍后重试',
  cancelled: '压缩已取消',
  changed: '历史在压缩过程中发生变化，请重试',
  commit: '压缩提交失败',
  persistence: '压缩完成但保存失败',
};

function modelRoute(value: unknown): ModelRoute | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const route = value as { provider?: unknown; model?: unknown; reasoningEffort?: unknown };
  if (typeof route.provider !== 'string' || !route.provider || typeof route.model !== 'string' || !route.model) {
    return undefined;
  }
  const effort = typeof route.reasoningEffort === 'string' && route.reasoningEffort.trim()
    ? route.reasoningEffort.trim()
    : undefined;
  return {
    provider: route.provider,
    model: route.model,
    ...(effort ? { reasoningEffort: effort } : {}),
  };
}

function sameRoute(left: ModelRoute | undefined, right: ModelRoute): boolean {
  return (
    left?.provider === right.provider &&
    left.model === right.model &&
    (left.reasoningEffort || undefined) === (right.reasoningEffort || undefined)
  );
}

function toAgentOptions(route: ModelRoute): { provider: string; model: string; reasoningEffort?: ReasoningEffortId } {
  return {
    provider: route.provider,
    model: route.model,
    ...(route.reasoningEffort ? { reasoningEffort: ReasoningEffortId(route.reasoningEffort) } : {}),
  };
}

export class SessionManager {
  private sessions = new Map<string, SessionRecord>();
  private readonly evictor: IdleEvictor;
  readonly modelResolver: ModelResolver;
  private readonly modelUpdates = new WeakMap<DshAgent, Promise<void>>();
  public questionChannel?: QuestionChannel;
  public approvalChannel?: ApprovalChannel;
  public waitForReplies?: (sessionId: string, signal?: AbortSignal) => Promise<void>;
  public onComposeAgent?: (agentCtx: Context, agent: DshAgent) => void;
  public onBeforeDropSession?: (conversationKey: string) => Promise<void> | void;
  public getDefaultPermissionMode?: () => SessionPermissionMode;

  constructor(
    private readonly ctx: Context,
    private readonly agents: DshAgentRegistry,
    private readonly config: ImQQBotConfig,
    private readonly logger: Logger,
    dataDir: string,
  ) {
    this.modelResolver = new ModelResolver(ctx, config, logger, dataDir);
    this.evictor = new IdleEvictor(this.sessions, config.sessionIdleTimeout, (key, record) => {
      this.logger.info(`evicting idle session: key=${key}`);
      this.sessions.delete(key);
      void Promise.resolve(this.onBeforeDropSession?.(this.conversationKey(record.scope, record.peerId))).catch(() => {});
      record.agent.cancel({ kind: 'user' });
      void record.handle.dispose().catch(() => {});
      this.questionChannel?.cancelPending(key);
      this.approvalChannel?.cancelPending(key);
    });
  }

  private conversationKey(scope: ChatScope, peerId: string): string {
    return `qq:${this.config.appId}:${scope}:${peerId}`;
  }

  private getService(name: string): unknown {
    try {
      return this.ctx.get(name as never);
    } catch {
      return undefined;
    }
  }

  private getPresetsService(): AgentPresetsLike | undefined {
    return this.getService('agentPresets') as AgentPresetsLike | undefined;
  }

  private async resolvePersistedPreset(sessionId: string): Promise<{ preset?: string } | undefined> {
    const query = this.getService('sessionQuery') as {
      observeSession(id: string, options: { projectionMode: 'all' }): Promise<{
        header: { agentPreset?: string };
        projections?: { values: Record<string, unknown> };
        [Symbol.dispose](): void;
      }>;
    } | undefined;
    if (query) {
      try {
        const observation = await query.observeSession(sessionId, { projectionMode: 'all' });
        try {
          const projected = observation.projections?.values.agentPreset;
          return {
            preset: typeof projected === 'string' ? projected : projected === null ? undefined : observation.header.agentPreset,
          };
        } finally {
          observation[Symbol.dispose]();
        }
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code !== 'SESSION_QUERY_SESSION_NOT_FOUND') throw err;
      }
    }
    const persistence = this.getService('sessionPersistence') as {
      stat(id: string): Promise<{ header?: { agentPreset?: string } } | undefined>;
    } | undefined;
    if (!persistence) return undefined;
    try {
      const stored = await persistence.stat(sessionId);
      return stored ? { preset: stored.header?.agentPreset } : undefined;
    } catch {
      return undefined;
    }
  }

  getEffectiveModel(scope: ChatScope, peerId: string): ModelRoute | undefined {
    return this.modelResolver.getEffectiveRoute(this.sessionKey(scope, peerId));
  }

  getEffectivePreset(scope: ChatScope, peerId: string): string | undefined {
    return this.getEffectivePresetByKey(this.sessionKey(scope, peerId));
  }

  private getEffectivePresetByKey(key: string): string | undefined {
    return this.modelResolver.getPreset(key)?.trim() || this.config.preset?.trim() || this.getPresetsService()?.defaultId;
  }

  async listPresets(): Promise<PresetEntry[]> {
    const presets = this.getPresetsService();
    if (!presets) return [];
    try {
      const list = await presets.list();
      return list.map((p) => ({ id: p.id, name: p.name, description: p.description }));
    } catch {
      return [];
    }
  }

  async setModelOverride(scope: ChatScope, peerId: string, route: ModelRoute): Promise<void> {
    const key = this.sessionKey(scope, peerId);
    const normalized = { provider: route.provider.trim(), model: route.model.trim() };
    if (!normalized.provider || !normalized.model || normalized.provider.length > 160 || normalized.model.length > 240) {
      throw new Error('模型配置无效');
    }
    const llm = this.getService('llm') as {
      listProviders?(): Array<string | { id: string }>;
      listModels?(provider: string): Promise<readonly { id: string }[]>;
    } | undefined;
    let available: boolean;
    if (typeof llm?.listProviders === 'function' && typeof llm.listModels === 'function') {
      available =
        llm.listProviders().some((p) => (typeof p === 'string' ? p : p.id) === normalized.provider) &&
        (await llm.listModels(normalized.provider)).some((m) => m.id === normalized.model);
    } else {
      available = (await this.modelResolver.listModels()).some(
        (m) => m.provider === normalized.provider && m.id === normalized.model,
      );
    }
    if (!available) throw new Error('当前部署未提供该模型，请先检查宿主配置或 /model 列表。');
    if (route.reasoningEffort?.trim()) {
      const requested = route.reasoningEffort.trim();
      const { known, reasoning } = await this.modelResolver.resolveModelReasoning(normalized.provider, normalized.model);
      if (known && !reasoning?.efforts.some((e) => e.id === requested)) {
        const supported = reasoning?.efforts.map((e) => e.id).join(', ') || '无';
        throw new Error(`模型 ${normalized.provider}:${normalized.model} 不支持思考等级 "${requested}"（支持：${supported}）。`);
      }
      this.modelResolver.setOverride(key, { ...normalized, reasoningEffort: requested });
      return;
    }
    this.modelResolver.setOverride(key, normalized);
  }

  async setReasoningEffortOverride(scope: ChatScope, peerId: string, effort?: string): Promise<ModelRoute> {
    const key = this.sessionKey(scope, peerId);
    const current = await this.modelResolver.resolveEffectiveRoute(key);
    if (!current) {
      throw new Error('当前没有可用的对话模型，请先配置默认模型');
    }
    const clean = effort?.trim() || undefined;
    if (clean) {
      const { known, reasoning } = await this.modelResolver.resolveModelReasoning(current.provider, current.model);
      if (known && !reasoning?.efforts.some((e) => e.id === clean)) {
        const supported = reasoning?.efforts.map((e) => e.id).join(', ') || '无';
        throw new Error(`模型 ${current.provider}:${current.model} 不支持思考等级 "${clean}"（支持：${supported}）。`);
      }
    }
    const nextRoute: ModelRoute = {
      provider: current.provider,
      model: current.model,
      ...(clean ? { reasoningEffort: clean } : {}),
    };
    this.modelResolver.setOverride(key, nextRoute);
    return nextRoute;
  }

  async setPresetOverride(scope: ChatScope, peerId: string, presetId: string): Promise<PresetSwitchOutcome> {
    const key = this.sessionKey(scope, peerId);
    const presets = this.getPresetsService();
    if (!presets) return { ok: false, reason: 'unavailable' };
    try {
      const resolved = await presets.resolve(presetId);
      if (resolved.broken !== undefined) return { ok: false, reason: 'broken', message: resolved.broken };
      this.modelResolver.setPreset(key, resolved.id);
      return { ok: true, presetId: resolved.id };
    } catch (err) {
      return { ok: false, reason: 'unknown-preset', message: err instanceof Error ? err.message : String(err) };
    }
  }

  async clearPresetOverride(scope: ChatScope, peerId: string): Promise<PresetSwitchOutcome> {
    this.modelResolver.clearPreset(this.sessionKey(scope, peerId));
    return { ok: true };
  }

  clearModelOverride(scope: ChatScope, peerId: string): void {
    this.modelResolver.clearOverride(this.sessionKey(scope, peerId));
  }

  listAvailableModels(): Promise<ModelEntry[]> {
    return this.modelResolver.listModels();
  }

  listProviders(): string[] {
    return this.modelResolver.listProviders();
  }

  getSessionRecord(scope: ChatScope, peerId: string): SessionRecord | undefined {
    return this.sessions.get(this.sessionKey(scope, peerId));
  }

  listSessionRecords(): SessionRecord[] {
    return [...this.sessions.values()];
  }

  getRecentExchanges(
    scope: ChatScope,
    peerId: string,
    maxMessages = 16,
  ): Array<{ role: 'user' | 'assistant'; text: string }> {
    const events = this.sessionEvents(this.getSessionRecord(scope, peerId));
    if (!events.length) return [];
    const items: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    for (const event of events) {
      if (event.type !== 'user/message' && event.type !== 'assistant/message') continue;
      const text = extractMessageText(event.data?.message ?? event.message);
      if (!text) continue;
      items.push({
        role: event.type === 'user/message' ? 'user' : 'assistant',
        text,
      });
    }
    return items.slice(-Math.max(1, maxMessages));
  }

  currentSessionIdFor(scope: ChatScope, peerId: string): string {
    const key = this.sessionKey(scope, peerId);
    return this.sessions.get(key)?.sessionId ?? this.currentSessionId(key);
  }

  getStatus(scope: ChatScope, peerId: string): SessionStatus {
    const record = this.getSessionRecord(scope, peerId);
    const route = record ? this.currentModel(record) : undefined;
    const shared = this.getEffectiveModel(scope, peerId);
    return {
      active: !!record,
      sessionId: record?.sessionId,
      provider: route?.provider,
      model: route?.model,
      reasoningEffort: route?.reasoningEffort,
      preset: record ? this.presetForAgent(record.agent) ?? record.agentPreset : undefined,
      defaultProvider: shared?.provider,
      defaultModel: shared?.model,
      defaultReasoningEffort: shared?.reasoningEffort,
      defaultPreset: this.getEffectivePreset(scope, peerId),
      lastActivity: record?.lastActivity,
      messageCount: this.countMessages(record),
    };
  }

  private sessionEvents(record: SessionRecord | undefined): readonly SessionEventLike[] {
    if (!record) return [];
    return record.agent.session.snapshotEvents?.() ?? record.agent.session.events ?? [];
  }

  getTokenUsage(scope: ChatScope, peerId: string): TokenUsageStats {
    const record = this.getSessionRecord(scope, peerId);
    const stats: TokenUsageStats = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const events = this.sessionEvents(record);
    if (!events.length) return stats;
    for (const event of events) {
      const usage = event.data?.usage ?? event.usage;
      if (event.type !== 'assistant/message' || !usage) continue;
      stats.input += usage.input ?? 0;
      stats.output += usage.output ?? 0;
      stats.cacheRead += usage.cacheRead ?? 0;
      stats.cacheWrite += usage.cacheWrite ?? 0;
    }
    return stats;
  }

  exportMarkdown(scope: ChatScope, peerId: string): string {
    const record = this.getSessionRecord(scope, peerId);
    const events = this.sessionEvents(record);
    if (!record || !events.length) return '';
    const lines = [`# QQ 会话导出\n`, `> session: ${record.sessionId}\n`];
    for (const event of events) {
      if (event.type === 'user/message' || event.type === 'assistant/message') {
        const text = extractMessageText(event.data?.message ?? event.message);
        if (text) lines.push(`## ${event.type === 'user/message' ? '用户' : '助手'}\n\n${text}\n`);
      }
    }
    return lines.join('\n');
  }

  private countMessages(record: SessionRecord | undefined): number {
    const events = this.sessionEvents(record);
    if (!events.length) return 0;
    let count = 0;
    for (const event of events) {
      if (event.type === 'user/message' || event.type === 'assistant/message') count++;
    }
    return count;
  }

  private sessionKey(scope: ChatScope, peerId: string): string {
    return `qqbot:${this.config.appId}:${scope}:${peerId}`;
  }

  private projection(agent: DshAgent, name: string): unknown {
    const projections = this.getService('sessionProjections') as { stateOf(session: unknown, key: string): unknown } | undefined;
    try {
      return projections?.stateOf(agent.session, name);
    } catch {
      return undefined;
    }
  }

  private presetForAgent(agent: DshAgent): string | undefined {
    if (agent.ctx) {
      const mounted = this.getPresetsService()?.composedPreset?.(agent.ctx);
      if (mounted !== undefined) return mounted;
    }
    const projected = this.projection(agent, 'agentPreset');
    return typeof projected === 'string' ? projected : projected === null ? undefined : agent.session.header?.agentPreset;
  }

  currentModel(record: SessionRecord): ModelRoute | undefined {
    const header = modelRoute(record.agent.session.requestHeader?.()?.config);
    if (record.agent.status === 'running' && header) return header;
    const pending = this.projection(record.agent, 'modelSelection') as { pending?: unknown } | undefined;
    if (pending !== undefined) return modelRoute(pending.pending) ?? header ?? modelRoute(record.agent.options);
    return record.selectedModel ?? header ?? modelRoute(record.agent.options);
  }

  private async alignModel(record: SessionRecord): Promise<void> {
    if (record.agent.status === 'running') return;
    const previous = this.modelUpdates.get(record.agent) ?? Promise.resolve();
    const update = previous.catch(() => {}).then(async () => {
      if (record.agent.status === 'running') return;
      const shared = await this.modelResolver.resolveEffectiveRoute(record.sessionKey);
      if (!shared || sameRoute(this.currentModel(record), shared)) return;
      const result = await this.ctx.sessionController.selectModel({
        sessionId: SessionId(record.sessionId),
        provider: shared.provider,
        model: shared.model,
        ...(shared.reasoningEffort ? { reasoningEffort: shared.reasoningEffort } : {}),
      });
      record.selectedModel = modelRoute(result.selected) ?? shared;
    });
    this.modelUpdates.set(record.agent, update);
    try {
      await update;
    } finally {
      if (this.modelUpdates.get(record.agent) === update) this.modelUpdates.delete(record.agent);
    }
  }

  private deriveSessionId(sessionKey: string): string {
    const hash = createHash('sha256').update(sessionKey).digest('hex');
    return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
  }

  private currentSessionId(sessionKey: string): string {
    return this.modelResolver.getSessionId(sessionKey) ?? this.deriveSessionId(sessionKey);
  }

  async composeAgentSetup(presetId?: string, required = false): Promise<PresetComposition> {
    const presets = this.getPresetsService();
    let resolvedId: string | undefined;
    if (presets) {
      try {
        const resolved = await presets.resolve(presetId);
        resolvedId = resolved.id;
      } catch (err) {
        if (required && presetId !== undefined) throw err;
        this.logger.warn(`preset ${presetId ?? '(default)'} unavailable, using host composition`);
      }
    } else if (required && presetId !== undefined) {
      throw new Error(`当前部署缺少会话原有 preset：${presetId}`);
    }

    return {
      agentPreset: resolvedId,
      setup: async (agentCtx: Context, agent: DshAgent) => {
        if (presets && resolvedId) {
          await presets.mount(agentCtx, resolvedId);
        }
        this.onComposeAgent?.(agentCtx, agent);
      },
    };
  }

  async getOrCreate(
    scope: ChatScope,
    peerId: string,
    senderId: string,
    replyTarget: ReplyTarget,
  ): Promise<SessionRecord> {
    const key = this.sessionKey(scope, peerId);
    const existing = this.sessions.get(key);
    if (existing) {
      existing.replyTarget = replyTarget;
      existing.lastActivity = Date.now();
      ensureSessionPermissionMode(this.ctx, existing.agent, this.getDefaultPermissionMode?.() ?? 'danger-full-access');
      await this.alignModel(existing);
      return existing;
    }

    const route = await this.modelResolver.resolveEffectiveRoute(key);
    const sessionId = SessionId(this.currentSessionId(key));

    let agent: DshAgent;
    let handle: DshAgentHandle | undefined;
    let agentPreset: string | undefined;

    const live = this.agents.get(sessionId);
    if (live) {
      agent = live;
      agentPreset = this.presetForAgent(live);
      if (live.ctx) this.onComposeAgent?.(live.ctx, live);
    } else {
      const persisted = await this.resolvePersistedPreset(sessionId);
      const presetId = persisted ? persisted.preset : this.getEffectivePresetByKey(key);
      const composed = await this.composeAgentSetup(persisted && presetId === undefined ? undefined : presetId, !!persisted);
      agentPreset = composed.agentPreset;
      try {
        const resumeRoute = this.modelResolver.getResumeRoute(key) ?? route;
        const validResumeEffort = resumeRoute
          ? await this.modelResolver.sanitizeReasoningEffort(resumeRoute.provider, resumeRoute.model, resumeRoute.reasoningEffort)
          : undefined;
        const normalizedResume = resumeRoute
          ? { provider: resumeRoute.provider, model: resumeRoute.model, ...(validResumeEffort ? { reasoningEffort: validResumeEffort } : {}) }
          : undefined;
        const resumed = await this.agents.resume({
          resumeSessionId: sessionId,
          ...(normalizedResume ? { agentOptions: toAgentOptions(normalizedResume) } : {}),
          ...(composed.setup ? { setup: composed.setup } : {}),
        });
        agent = resumed.agent;
        handle = resumed;
      } catch (error) {
        if (persisted) throw error;
        const created = await this.agents.create({
          sessionId,
          meta: {
            cwd: this.config.cwd || process.cwd(),
            ...(agentPreset ? { agentPreset } : {}),
          },
          ...(route ? { agentOptions: toAgentOptions(route) } : {}),
          ...(composed.setup ? { setup: composed.setup } : {}),
        });
        agent = created.agent;
        handle = created;
      }
    }

    const record: SessionRecord = {
      sessionKey: key,
      sessionId,
      agent,
      handle: handle ?? { agent, dispose: async () => {} },
      replyTarget,
      scope,
      peerId,
      senderId,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      agentPreset,
    };

    this.sessions.set(key, record);
    ensureSessionPermissionMode(this.ctx, agent, this.getDefaultPermissionMode?.() ?? 'danger-full-access');
    await this.alignModel(record);
    return record;
  }

  findBySessionId(sessionId: string): SessionRecord | undefined {
    for (const record of this.sessions.values()) {
      if (record.sessionId === sessionId) return record;
    }
    return undefined;
  }

  findByAgent(agent: DshAgent): SessionRecord | undefined {
    for (const record of this.sessions.values()) {
      if (record.agent === agent) return record;
    }
    return undefined;
  }

  interrupt(scope: ChatScope, peerId: string): void {
    const record = this.getSessionRecord(scope, peerId);
    if (!record) return;
    record.abortRequest?.();
    record.agent.cancel({ kind: 'user' });
    this.questionChannel?.cancelPending(record.sessionKey);
    this.approvalChannel?.cancelPending(record.sessionKey);
  }

  async remove(
    scope: ChatScope,
    peerId: string,
    options?: { skipBeforeDrop?: boolean },
  ): Promise<{ previousSessionId: string; nextSessionId: string }> {
    const key = this.sessionKey(scope, peerId);
    const record = this.sessions.get(key);
    const previousSessionId = record?.sessionId ?? this.currentSessionId(key);
    if (!options?.skipBeforeDrop) {
      await Promise.resolve(this.onBeforeDropSession?.(this.conversationKey(scope, peerId))).catch(() => {});
    }
    const nextSessionId = randomUUID();
    this.modelResolver.setSessionId(key, nextSessionId);
    if (!record) return { previousSessionId, nextSessionId };
    this.sessions.delete(key);
    record.agent.cancel({ kind: 'user' });
    await record.handle.dispose().catch(() => {});
    return { previousSessionId, nextSessionId };
  }

  async compact(scope: ChatScope, peerId: string): Promise<CompactOutcome> {
    const key = this.sessionKey(scope, peerId);
    const record = this.sessions.get(key);
    if (!record) return { ok: false, reason: 'no-session' };
    if (record.agent.status !== 'idle') return { ok: false, reason: 'busy' };

    let compaction: CompactionServiceLike | undefined;
    try {
      const presets = this.getPresetsService();
      compaction = (presets?.serviceFor?.(record.agent, 'compaction') ?? this.getService('compaction')) as CompactionServiceLike | undefined;
    } catch {
      compaction = undefined;
    }
    if (!compaction) return { ok: false, reason: 'unavailable' };

    const route = this.modelResolver.getEffectiveRoute(key);
    try {
      const result = await compaction.compactNow(
        {
          session: record.agent.session,
          options: { provider: route?.provider, model: route?.model },
          runMaintenance: record.agent.runMaintenance?.bind(record.agent),
        },
        new AbortController().signal,
      );
      if (result === null) return { ok: true, shadowed: 0, tokens: 0 };
      return { ok: true, shadowed: result.shadowedSeqs.length, tokens: result.shadowedTokenCount };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'summary') return { ok: true, shadowed: 0, tokens: 0 };
      if (code && code in COMPACTION_ERROR_HINTS) {
        return { ok: false, reason: 'failed', message: COMPACTION_ERROR_HINTS[code] };
      }
      return { ok: false, reason: 'failed', message: err instanceof Error ? err.message : String(err) };
    }
  }

  async resetAllSessions(): Promise<string[]> {
    const records = [...this.sessions.entries()];
    const activeIds = records.map(([, r]) => r.sessionId).filter(Boolean);
    const storedIds = this.modelResolver.clearAllSessionIds();
    this.sessions.clear();
    for (const [key, record] of records) {
      record.abortRequest?.();
      record.agent.cancel({ kind: 'user' });
      this.questionChannel?.cancelPending(key);
      this.approvalChannel?.cancelPending(key);
    }
    await Promise.allSettled(records.map(([, r]) => r.handle.dispose()));
    return [...new Set([...activeIds, ...storedIds])];
  }

  async disposeAll(): Promise<void> {
    this.evictor.dispose();
    const records = [...this.sessions.values()];
    this.sessions.clear();
    for (const record of records) {
      record.abortRequest?.();
      record.agent.cancel({ kind: 'user' });
    }
    await Promise.allSettled([
      ...records.map((r) => r.handle.dispose()),
      ...records
        .filter((r) => r.agent.status === 'running')
        .map(async (r) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              r.agent.whenIdle().catch(() => {}),
              new Promise<void>((resolve) => {
                timer = setTimeout(resolve, 2500);
                timer.unref?.();
              }),
            ]);
          } finally {
            if (timer) clearTimeout(timer);
          }
        }),
    ]);
  }

  async quiesce(): Promise<void> {
    const agents = [...this.sessions.values()].map((r) => r.agent);
    for (const agent of agents) agent.cancel({ kind: 'user' });
    await Promise.all(agents.map((agent) => agent.whenIdle()));
  }

  get size(): number {
    return this.sessions.size;
  }
}

function extractMessageText(message: SessionEventLike['message']): string {
  const blocks = message?.content;
  if (!blocks || !Array.isArray(blocks)) return '';
  return blocks
    .filter((b) => b.type === 'text' && b.text)
    .map((b) => b.text!)
    .join('\n')
    .trim();
}

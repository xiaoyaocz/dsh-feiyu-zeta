import { BlockAssembler, createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { z } from 'zod';
const distillOutputSchema = z.object({
    episodeSummary: z.string().trim().max(400).optional(),
    topics: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
    mood: z.string().trim().max(200).optional(),
    personUpdates: z.array(z.object({
        personId: z.string().trim().min(1),
        displayName: z.string().trim().min(1).max(80).optional(),
        relationship: z.string().trim().max(300).optional(),
        impression: z.string().trim().max(800).optional(),
        commStyle: z.string().trim().max(400).optional(),
    })).max(8).optional(),
    memories: z.array(z.object({
        action: z.enum(['add', 'update', 'supersede', 'forget']).default('add'),
        id: z.string().trim().optional(),
        replacesId: z.string().trim().optional(),
        kind: z.enum(['fact', 'preference', 'promise', 'experience', 'self_note']).default('fact'),
        content: z.string().trim().max(1000).optional(),
        subjectPersonId: z.string().trim().optional(),
        audience: z.string().trim().max(120).optional(),
        importance: z.number().int().min(1).max(5).optional(),
        tags: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
    })).max(12).optional(),
});
const DISTILL_SYSTEM_PROMPT = [
    '你是后台记忆整理器，负责把最近几轮自然对话沉淀成长期记忆、人物印象和经历摘要。',
    '只输出合法 JSON，不要输出多余解释或 markdown 以外的文字。',
    '提取原则：',
    '1. 只记录对话里真实明确出现的新事实、个人偏好、承诺约定、重要经历或自然的人物印象变化；没营养的寒暄不要硬存。',
    '2. 隐私分寸：私聊里的个人隐私默认 audience 设为 "person:<personId>"；群聊公开信息设为 "group:<peerId>"；适合全部聊天都知道的通用常识/自己的决定设为 "shared"；纯内心独白设为 "self"。',
    '3. 若新信息推翻了已有记忆（例如改了称呼、换了喜好、完成了约定），使用 action="supersede" 并填 replacesId，或 action="forget" 标明 id。',
    '4. JSON 字段格式：',
    '{',
    '  "episodeSummary": "1-2句自然语言概括这段发生了什么",',
    '  "topics": ["关键词1", "关键词2"],',
    '  "mood": "可选：此刻心情简短变化",',
    '  "personUpdates": [{"personId": "p_xxx", "relationship": "...", "impression": "...", "commStyle": "..."}],',
    '  "memories": [{"action": "add|supersede|forget", "kind": "fact|preference|promise|experience|self_note", "content": "...", "subjectPersonId": "p_xxx", "audience": "person:p_xxx|group:xxx|shared|self", "importance": 1-5, "tags": ["..."], "replacesId": "mem_xxx"}]',
    '}',
].join('\n');
const handoverOutputSchema = z.object({
    summary: z.string().trim().max(700).optional(),
    ongoingTopics: z.array(z.string().trim().min(1).max(80)).max(6).optional(),
    openLoops: z.array(z.string().trim().min(1).max(140)).max(6).optional(),
    carryMemories: z.array(z.object({
        kind: z.enum(['fact', 'preference', 'promise', 'experience', 'self_note']).default('fact'),
        content: z.string().trim().min(1).max(600),
        importance: z.number().int().min(1).max(5).optional(),
        tags: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
    })).max(4).optional(),
});
const HANDOVER_SYSTEM_PROMPT = [
    '你是对话上下文交接整理器。这段 QQ 会话即将“翻篇新开一段轻量对话”以防上下文爆炸，需要把最关键的现场衔接点浓缩成简练备忘。',
    '只输出合法 JSON，不要多余解释。',
    '整理原则：',
    '1. summary：2-4 句话概括这段对话一直在聊什么、群里/对方最近在关心什么事、聊天氛围如何（保留时间线索与人名）。如有 previousHandover，只合并仍未过时的跨天背景。',
    '2. ongoingTopics：当前正在聊的 1-5 个活跃话题、群梗或共同语境（短语）。',
    '3. openLoops：尚未聊完的问题、答应对方稍后要做的事、待跟进事项。没有则空数组 []。',
    '4. carryMemories：仅当还有遗漏的非常重要且跨对话长期有用的事实/偏好/约定才补充 0-3 条。',
    'JSON 格式：',
    '{',
    '  "summary": "...",',
    '  "ongoingTopics": ["..."],',
    '  "openLoops": ["..."],',
    '  "carryMemories": [{"kind": "fact|preference|promise|experience|self_note", "content": "...", "importance": 3, "tags": ["..."]}]',
    '}',
].join('\n');
export function formatRecentTurnsExcerpt(turns, keepRecentTurns) {
    const maxLines = Math.max(0, keepRecentTurns) * 2;
    if (maxLines <= 0 || !turns.length)
        return '';
    const slice = turns.slice(-maxLines);
    const lines = [];
    let total = 0;
    for (const t of slice) {
        const clean = t.content.replace(/\s+/g, ' ').trim().slice(0, 240);
        if (!clean)
            continue;
        const prefix = t.role === 'assistant' ? '我' : (t.speakerName || '对方');
        const line = `${prefix}：${clean}`;
        if (total + line.length + 1 > 1800)
            break;
        lines.push(line);
        total += line.length + 1;
    }
    return lines.join('\n');
}
function extractJsonObject(raw) {
    const trimmed = raw.trim();
    const fenced = /```(?:json)?\s*([\s\S]*?)```/iu.exec(trimmed);
    const candidate = fenced?.[1]?.trim() || trimmed;
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
        return JSON.parse(candidate.slice(first, last + 1));
    }
    return JSON.parse(candidate);
}
export class MemoryDistiller {
    options;
    timers = new Map();
    counts = new Map();
    inflight = new Set();
    chain = Promise.resolve();
    disposed = false;
    constructor(options) {
        this.options = options;
    }
    schedule(conversationKey) {
        if (this.disposed)
            return;
        const settings = this.options.getSettings().memory;
        if (!settings.enabled || !settings.autoDistill)
            return;
        const count = (this.counts.get(conversationKey) ?? 0) + 1;
        this.counts.set(conversationKey, count);
        const existing = this.timers.get(conversationKey);
        if (existing)
            clearTimeout(existing);
        const delayMs = count >= settings.distillEveryTurns ? 500 : settings.distillDelaySec * 1000;
        const timer = setTimeout(() => {
            this.timers.delete(conversationKey);
            this.counts.delete(conversationKey);
            void this.enqueue(conversationKey);
        }, delayMs);
        timer.unref?.();
        this.timers.set(conversationKey, timer);
    }
    async flushConversation(conversationKey, options) {
        const timer = this.timers.get(conversationKey);
        if (timer) {
            clearTimeout(timer);
            this.timers.delete(conversationKey);
        }
        this.counts.delete(conversationKey);
        return this.enqueue(conversationKey, options?.force === true);
    }
    async distillAllPending() {
        const keys = this.options.engine.pendingConversationKeys();
        let processed = 0;
        let memoriesAdded = 0;
        for (const key of keys) {
            const added = await this.enqueue(key, false);
            processed++;
            memoriesAdded += added;
        }
        return { processed, memoriesAdded };
    }
    enqueue(conversationKey, force = false) {
        if (this.disposed)
            return Promise.resolve(0);
        const task = this.chain
            .catch(() => 0)
            .then(() => this.runOne(conversationKey, force))
            .catch((err) => {
            if (!this.disposed) {
                this.options.logger.warn(`memory distill skipped (${conversationKey}): ${err instanceof Error ? err.message : String(err)}`);
            }
            return 0;
        });
        this.chain = task;
        return task;
    }
    async resolveRoute() {
        const memCfg = this.options.getSettings().memory;
        const explicitEffort = memCfg.distillReasoningEffort?.trim() || undefined;
        let route;
        if (memCfg.distillProvider && memCfg.distillModel) {
            route = {
                provider: memCfg.distillProvider,
                model: memCfg.distillModel,
                ...(explicitEffort ? { reasoningEffort: explicitEffort } : {}),
            };
        }
        else {
            const fallback = await this.options.fallbackRoute?.();
            if (fallback?.provider && fallback.model) {
                const eff = explicitEffort ?? (fallback.reasoningEffort?.trim() || undefined);
                route = {
                    provider: fallback.provider,
                    model: fallback.model,
                    ...(eff ? { reasoningEffort: eff } : {}),
                };
            }
            else {
                try {
                    const def = this.options.ctx.get('agentDefaultModel')?.currentSelection();
                    if (def?.provider && def.model) {
                        route = {
                            provider: def.provider,
                            model: def.model,
                            ...(explicitEffort ? { reasoningEffort: explicitEffort } : {}),
                        };
                    }
                }
                catch {
                    // Optional service
                }
            }
        }
        if (!route)
            return undefined;
        if (route.reasoningEffort && this.options.sanitizeReasoningEffort) {
            const valid = await this.options.sanitizeReasoningEffort(route.provider, route.model, route.reasoningEffort).catch(() => route.reasoningEffort);
            return {
                provider: route.provider,
                model: route.model,
                ...(valid ? { reasoningEffort: valid } : {}),
            };
        }
        return route;
    }
    async runOne(conversationKey, force = false) {
        if (this.disposed)
            return 0;
        const settings = this.options.getSettings().memory;
        if (!settings.enabled || (!settings.autoDistill && !force))
            return 0;
        const route = await this.resolveRoute();
        const llm = (() => {
            try {
                return this.options.ctx.get('llm');
            }
            catch {
                return undefined;
            }
        })();
        if (!route || !llm?.stream)
            return 0;
        let totalAdded = 0;
        const maxPasses = force ? 4 : 1;
        for (let pass = 0; pass < maxPasses; pass++) {
            if (this.disposed)
                break;
            const pending = this.options.engine.getPendingTurns(conversationKey, force ? 30 : 24);
            if (!pending.length)
                break;
            const first = pending[0];
            const personIds = [...new Set(pending.map((t) => t.speakerPersonId).filter((x) => !!x))];
            const people = personIds
                .map((id) => this.options.engine.getPerson(id))
                .filter((p) => !!p);
            const existingMemories = people.flatMap((p) => this.options.engine.listMemories({ personId: p.id, limit: 12 })).slice(0, 20);
            const payload = {
                conversation: {
                    key: conversationKey,
                    label: first.conversationLabel,
                    scope: first.scope,
                    peerId: first.peerId,
                },
                participants: people.map((p) => ({
                    personId: p.id,
                    displayName: p.displayName,
                    relationship: p.relationship,
                    impression: p.impression,
                    commStyle: p.commStyle,
                })),
                existingMemories: existingMemories.map((m) => ({
                    id: m.id,
                    kind: m.kind,
                    content: m.content,
                    audience: m.audience,
                })),
                turns: pending.map((t) => ({
                    role: t.role,
                    speakerPersonId: t.speakerPersonId,
                    speakerName: t.speakerName,
                    content: t.content,
                })),
            };
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(new Error('distill timeout')), 45_000);
            timeout.unref?.();
            this.inflight.add(controller);
            try {
                const msg = createUserMessage({
                    content: [{ type: 'text', text: JSON.stringify(payload) }],
                    source: { kind: 'companion-distill' },
                });
                const assembler = new BlockAssembler();
                for await (const chunk of llm.stream({
                    provider: route.provider,
                    model: route.model,
                    ...(route.reasoningEffort ? { reasoningEffort: ReasoningEffortId(route.reasoningEffort) } : {}),
                    system: DISTILL_SYSTEM_PROMPT,
                    messages: [msg],
                    maxTokens: 1200,
                    signal: controller.signal,
                })) {
                    assembler.push(chunk);
                }
                if (assembler.finish.kind === 'error' || assembler.finish.kind === 'aborted') {
                    throw new Error(assembler.finish.failure.message);
                }
                const rawText = assembler.blocks()
                    .filter((b) => b.type === 'text')
                    .map((b) => b.text)
                    .join('\n')
                    .trim();
                if (!rawText)
                    break;
                const parsed = distillOutputSchema.parse(extractJsonObject(rawText));
                const epId = this.options.engine.markTurnsDistilled(conversationKey, pending.map((p) => p.id), parsed.episodeSummary, parsed.topics, parsed.mood);
                if (parsed.mood && this.options.onMoodChanged) {
                    await this.options.onMoodChanged(parsed.mood);
                }
                for (const pu of parsed.personUpdates ?? []) {
                    try {
                        this.options.engine.updatePerson(pu.personId, {
                            ...(pu.displayName ? { displayName: pu.displayName } : {}),
                            ...(pu.relationship !== undefined ? { relationship: pu.relationship } : {}),
                            ...(pu.impression !== undefined ? { impression: pu.impression } : {}),
                            ...(pu.commStyle !== undefined ? { commStyle: pu.commStyle } : {}),
                        });
                    }
                    catch {
                        // Ignore unknown personId from model hallucination
                    }
                }
                for (const op of parsed.memories ?? []) {
                    if (op.action === 'forget' && op.id) {
                        this.options.engine.forgetMemory(op.id);
                        continue;
                    }
                    if (op.action === 'update' && op.id && op.content) {
                        try {
                            this.options.engine.updateMemory(op.id, {
                                content: op.content,
                                kind: op.kind,
                                ...(op.audience ? { audience: op.audience } : {}),
                                ...(op.tags ? { tags: op.tags } : {}),
                                ...(op.importance !== undefined ? { importance: op.importance } : {}),
                            });
                        }
                        catch {
                            // Ignore missing id
                        }
                        continue;
                    }
                    if ((op.action === 'add' || op.action === 'supersede') && op.content) {
                        const defaultAudience = first.scope === 'life'
                            ? 'self'
                            : first.scope === 'group'
                                ? `group:${first.peerId}`
                                : personIds[0]
                                    ? `person:${personIds[0]}`
                                    : 'shared';
                        this.options.engine.addMemory({
                            kind: op.kind,
                            content: op.content,
                            subjectPersonId: op.subjectPersonId || personIds[0],
                            conversationKey,
                            audience: op.audience || defaultAudience,
                            tags: op.tags ?? [],
                            importance: op.importance ?? 3,
                            sourceEpisodeId: epId,
                            supersedesId: op.action === 'supersede' ? op.replacesId : undefined,
                        });
                        totalAdded++;
                    }
                }
            }
            finally {
                clearTimeout(timeout);
                this.inflight.delete(controller);
            }
        }
        return totalAdded;
    }
    async createHandover(input) {
        const recentExcerpt = formatRecentTurnsExcerpt(input.turns, input.keepRecentTurns);
        const episodeBits = (input.recentEpisodes ?? [])
            .slice(0, 2)
            .map((ep) => ep.summary.trim())
            .filter(Boolean);
        const tailText = input.turns
            .slice(-4)
            .map((t) => `${t.role === 'assistant' ? '我' : (t.speakerName || '对方')}：${t.content.replace(/\s+/g, ' ').trim().slice(0, 120)}`)
            .filter(Boolean)
            .join('；');
        const fallbackSummary = (episodeBits.join('；') ||
            tailText ||
            input.previousHandover?.summary ||
            '').slice(0, 700);
        const route = await this.resolveRoute();
        const llm = (() => {
            try {
                return this.options.ctx.get('llm');
            }
            catch {
                return undefined;
            }
        })();
        if (this.disposed || !input.turns.length || !route || !llm?.stream) {
            return {
                summary: fallbackSummary,
                ongoingTopics: input.previousHandover?.ongoingTopics ?? [],
                openLoops: input.previousHandover?.openLoops ?? [],
                recentExcerpt,
                memoriesAdded: 0,
                usedLlm: false,
            };
        }
        const payload = {
            conversation: {
                key: input.conversationKey,
                label: input.conversationLabel,
                scope: input.scope,
                peerId: input.peerId,
            },
            previousHandover: input.previousHandover
                ? {
                    summary: input.previousHandover.summary,
                    ongoingTopics: input.previousHandover.ongoingTopics,
                    openLoops: input.previousHandover.openLoops,
                }
                : undefined,
            recentEpisodes: (input.recentEpisodes ?? []).slice(0, 3).map((ep) => ({
                summary: ep.summary,
                topics: ep.topics,
            })),
            turns: input.turns.slice(-36).map((t) => ({
                role: t.role,
                speakerName: t.speakerName,
                content: t.content.slice(0, 500),
            })),
        };
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(new Error('handover timeout')), 30_000);
        timeout.unref?.();
        this.inflight.add(controller);
        try {
            const msg = createUserMessage({
                content: [{ type: 'text', text: JSON.stringify(payload) }],
                source: { kind: 'companion-distill' },
            });
            const assembler = new BlockAssembler();
            for await (const chunk of llm.stream({
                provider: route.provider,
                model: route.model,
                ...(route.reasoningEffort ? { reasoningEffort: ReasoningEffortId(route.reasoningEffort) } : {}),
                system: HANDOVER_SYSTEM_PROMPT,
                messages: [msg],
                maxTokens: 900,
                signal: controller.signal,
            })) {
                assembler.push(chunk);
            }
            if (assembler.finish.kind === 'error' || assembler.finish.kind === 'aborted') {
                throw new Error(assembler.finish.failure.message);
            }
            const rawText = assembler.blocks()
                .filter((b) => b.type === 'text')
                .map((b) => b.text)
                .join('\n')
                .trim();
            if (!rawText)
                throw new Error('empty handover response');
            const parsed = handoverOutputSchema.parse(extractJsonObject(rawText));
            let memoriesAdded = 0;
            if (this.options.getSettings().memory.enabled && parsed.carryMemories?.length) {
                const defaultAudience = input.scope === 'life'
                    ? 'self'
                    : input.scope === 'group'
                        ? `group:${input.peerId}`
                        : 'shared';
                for (const cm of parsed.carryMemories) {
                    this.options.engine.addMemory({
                        kind: cm.kind,
                        content: cm.content,
                        conversationKey: input.conversationKey,
                        audience: defaultAudience,
                        tags: cm.tags ?? ['会话交接'],
                        importance: cm.importance ?? 3,
                    });
                    memoriesAdded++;
                }
            }
            return {
                summary: parsed.summary || fallbackSummary,
                ongoingTopics: parsed.ongoingTopics ?? [],
                openLoops: parsed.openLoops ?? [],
                recentExcerpt,
                memoriesAdded,
                usedLlm: true,
            };
        }
        catch (err) {
            if (!this.disposed) {
                this.options.logger.warn(`handover synthesis fallback (${input.conversationKey}): ${err instanceof Error ? err.message : String(err)}`);
            }
            return {
                summary: fallbackSummary,
                ongoingTopics: input.previousHandover?.ongoingTopics ?? [],
                openLoops: input.previousHandover?.openLoops ?? [],
                recentExcerpt,
                memoriesAdded: 0,
                usedLlm: false,
            };
        }
        finally {
            clearTimeout(timeout);
            this.inflight.delete(controller);
        }
    }
    async cancelPending() {
        for (const timer of this.timers.values())
            clearTimeout(timer);
        this.timers.clear();
        this.counts.clear();
        for (const ctl of this.inflight)
            ctl.abort();
        await this.chain.catch(() => { });
    }
    async dispose() {
        this.disposed = true;
        for (const timer of this.timers.values())
            clearTimeout(timer);
        this.timers.clear();
        this.counts.clear();
        for (const ctl of this.inflight)
            ctl.abort();
        await this.chain.catch(() => { });
    }
}
//# sourceMappingURL=distiller.js.map
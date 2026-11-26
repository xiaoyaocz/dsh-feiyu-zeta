import { formatRecentTurnsExcerpt } from "../memory/distiller.js";
import { dayInZone } from "./runtime.js";
import { qqConversationKey } from "./state.js";
/**
 * Compute the rolling daily schedule slot (`YYYY-MM-DD`) in `timeZone`.
 * Before `dailyHour`, the active slot belongs to the previous calendar day.
 */
export function dailySlotId(ts, dailyHour, timeZone) {
    const date = new Date(ts);
    const day = dayInZone(timeZone, date);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(date));
    if (hour >= dailyHour)
        return day;
    const [yStr, mStr, dStr] = day.split('-');
    const prevUtc = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) - 1));
    const y = prevUtc.getUTCFullYear();
    const m = String(prevUtc.getUTCMonth() + 1).padStart(2, '0');
    const d = String(prevUtc.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}
export function evaluateRotationDue(input) {
    const { settings, scope } = input;
    if (!settings.enabled)
        return { due: false };
    if (scope === 'group' && !settings.groupEnabled)
        return { due: false };
    if (scope === 'c2c' && !settings.c2cEnabled)
        return { due: false };
    if (!input.hasActivity)
        return { due: false };
    if (settings.maxMessages > 0 && input.messageCount >= settings.maxMessages) {
        return { due: true, reason: 'message_limit' };
    }
    if (settings.maxTokens > 0 && input.tokenCount >= settings.maxTokens) {
        return { due: true, reason: 'token_limit' };
    }
    if (settings.mode === 'interval') {
        const hours = scope === 'group' ? settings.groupIntervalHours : settings.c2cIntervalHours;
        const intervalMs = Math.max(1, hours) * 3_600_000;
        const anchor = input.sessionStartedAt > 0 ? input.sessionStartedAt : input.lastRotatedAt;
        if (anchor > 0 && input.now - anchor >= intervalMs) {
            return { due: true, reason: 'scheduled_interval' };
        }
        return { due: false };
    }
    // Daily fixed hour mode
    if (input.sessionStartedAt > 0) {
        const nowSlot = dailySlotId(input.now, settings.dailyHour, input.timeZone);
        const startedSlot = dailySlotId(input.sessionStartedAt, settings.dailyHour, input.timeZone);
        const rotatedSlot = input.lastRotatedAt > 0 ? dailySlotId(input.lastRotatedAt, settings.dailyHour, input.timeZone) : '';
        if (startedSlot < nowSlot && rotatedSlot < nowSlot) {
            return { due: true, reason: 'scheduled_daily' };
        }
    }
    return { due: false };
}
export class SessionRotator {
    options;
    inflight = new Map();
    timer;
    disposed = false;
    constructor(options) {
        this.options = options;
    }
    start() {
        if (this.disposed || this.timer)
            return;
        const intervalMs = Math.max(5_000, this.options.sweepIntervalMs ?? 60_000);
        this.timer = setInterval(() => {
            void this.sweepDueConversations();
        }, intervalMs);
        this.timer.unref?.();
    }
    async dispose() {
        this.disposed = true;
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = undefined;
        }
        await Promise.allSettled([...this.inflight.values()]);
    }
    getMetrics(scope, peerId) {
        const appId = this.options.runtime.appId;
        const convKey = qqConversationKey(appId, scope, peerId);
        const handover = this.options.runtime.memory.getHandover(convKey);
        const lastRotatedAt = handover?.rotatedAt ?? 0;
        const activity = this.options.runtime.memory.getConversationActivity(convKey, lastRotatedAt);
        const liveRecord = this.options.manager.getSessionRecord(scope, peerId);
        const status = this.options.manager.getStatus(scope, peerId);
        const usage = this.options.manager.getTokenUsage(scope, peerId);
        const liveTokens = usage.input + usage.output;
        const liveMessages = status.messageCount;
        const effectiveMessages = Math.max(liveMessages, activity.turnCount);
        const hasActivity = effectiveMessages > 0;
        const sessionStartedAt = Math.min(...[activity.firstTurnAt ?? Number.POSITIVE_INFINITY, liveRecord?.createdAt ?? Number.POSITIVE_INFINITY].filter((v) => Number.isFinite(v) && v > 0));
        return {
            convKey,
            handover,
            activity,
            liveRecord,
            liveMessages,
            liveTokens,
            effectiveMessages,
            hasActivity,
            sessionStartedAt: Number.isFinite(sessionStartedAt) ? sessionStartedAt : 0,
            lastRotatedAt,
        };
    }
    async sweepDueConversations() {
        if (this.disposed || this.options.runtime.maintenance || !this.options.runtime.appId)
            return [];
        const settings = this.options.runtime.state.settings;
        if (!settings.rotation.enabled)
            return [];
        const targets = new Map();
        for (const conv of this.options.runtime.state.conversations(this.options.runtime.appId)) {
            if (conv.active === false)
                continue;
            targets.set(`${conv.scope}:${conv.peerId}`, { scope: conv.scope, peerId: conv.peerId });
        }
        for (const rec of this.options.manager.listSessionRecords()) {
            targets.set(`${rec.scope}:${rec.peerId}`, { scope: rec.scope, peerId: rec.peerId });
        }
        const now = Date.now();
        const results = [];
        for (const { scope, peerId } of targets.values()) {
            if (this.disposed || this.options.runtime.maintenance)
                break;
            const metrics = this.getMetrics(scope, peerId);
            if (metrics.liveRecord?.agent.status === 'running')
                continue;
            const evaluation = evaluateRotationDue({
                settings: settings.rotation,
                timeZone: settings.life.timeZone,
                scope,
                now,
                hasActivity: metrics.hasActivity,
                sessionStartedAt: metrics.sessionStartedAt,
                lastRotatedAt: metrics.lastRotatedAt,
                messageCount: metrics.effectiveMessages,
                tokenCount: metrics.liveTokens,
            });
            if (!evaluation.due || !evaluation.reason)
                continue;
            try {
                results.push(await this.rotateConversation(scope, peerId, evaluation.reason));
            }
            catch (err) {
                this.options.logger.warn(`[session-rotator] sweep rotate failed (${metrics.convKey}): ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        return results;
    }
    async maybeRotateBeforeTurn(scope, peerId) {
        if (this.disposed || this.options.runtime.maintenance || !this.options.runtime.appId)
            return undefined;
        const settings = this.options.runtime.state.settings;
        if (!settings.rotation.enabled)
            return undefined;
        const metrics = this.getMetrics(scope, peerId);
        if (metrics.liveRecord?.agent.status === 'running')
            return undefined;
        const evaluation = evaluateRotationDue({
            settings: settings.rotation,
            timeZone: settings.life.timeZone,
            scope,
            now: Date.now(),
            hasActivity: metrics.hasActivity,
            sessionStartedAt: metrics.sessionStartedAt,
            lastRotatedAt: metrics.lastRotatedAt,
            messageCount: metrics.effectiveMessages,
            tokenCount: metrics.liveTokens,
        });
        if (!evaluation.due || !evaluation.reason)
            return undefined;
        return this.rotateConversation(scope, peerId, evaluation.reason);
    }
    rotateConversation(scope, peerId, reason, options) {
        const convKey = qqConversationKey(this.options.runtime.appId, scope, peerId);
        const existing = this.inflight.get(convKey);
        if (existing)
            return existing;
        const task = this.doRotate(scope, peerId, convKey, reason, options).finally(() => {
            if (this.inflight.get(convKey) === task)
                this.inflight.delete(convKey);
        });
        this.inflight.set(convKey, task);
        return task;
    }
    async doRotate(scope, peerId, convKey, reason, options) {
        if (this.disposed) {
            return { rotated: false, skippedReason: 'disposed', conversationKey: convKey, scope, peerId, reason, memoriesAdded: 0 };
        }
        const metrics = this.getMetrics(scope, peerId);
        if (!options?.force && metrics.liveRecord?.agent.status === 'running') {
            return { rotated: false, skippedReason: 'busy', conversationKey: convKey, scope, peerId, reason, memoriesAdded: 0 };
        }
        const settings = this.options.runtime.state.settings;
        const conv = this.options.runtime.state
            .conversations(this.options.runtime.appId)
            .find((c) => c.scope === scope && c.peerId === peerId);
        const label = conv?.alias || conv?.title || `${scope === 'group' ? '群聊' : '私聊'} · ${peerId.slice(0, 8)}`;
        // Gather recent turns before resetting the session or flushing turns
        const bufferTurns = this.options.runtime.memory.getRecentTurns(convKey, Math.max(24, settings.rotation.keepRecentTurns * 2 + 12));
        const turns = bufferTurns.length
            ? bufferTurns.map((t) => ({
                role: t.role,
                speakerName: t.speakerName,
                content: t.content,
                occurredAt: t.occurredAt,
            }))
            : this.options.manager.getRecentExchanges(scope, peerId, Math.max(16, settings.rotation.keepRecentTurns * 2 + 4)).map((ex) => ({
                role: ex.role,
                content: ex.text,
            }));
        let memoriesAdded = 0;
        const distiller = this.options.distiller ?? this.options.runtime.distiller;
        // Layer 1: Force-flush pending turns into long-term knowledge base
        if (settings.rotation.distillBeforeRotate && settings.memory.enabled && distiller) {
            memoriesAdded += await distiller.flushConversation(convKey, { force: true }).catch(() => 0);
        }
        // Layer 2: Create structured handover note (with extractive fallback)
        const recentEpisodes = this.options.runtime.memory.listEpisodes({ conversationKey: convKey, limit: 4 });
        let summary = metrics.handover?.summary ?? '';
        let ongoingTopics = metrics.handover?.ongoingTopics ?? [];
        let openLoops = metrics.handover?.openLoops ?? [];
        let recentExcerpt = formatRecentTurnsExcerpt(turns, settings.rotation.keepRecentTurns);
        if (turns.length > 0 || recentEpisodes.length > 0 || metrics.handover) {
            if (distiller) {
                const draft = await distiller.createHandover({
                    conversationKey: convKey,
                    conversationLabel: label,
                    scope,
                    peerId,
                    turns,
                    previousHandover: metrics.handover,
                    keepRecentTurns: settings.rotation.keepRecentTurns,
                    recentEpisodes,
                });
                summary = draft.summary;
                ongoingTopics = draft.ongoingTopics;
                openLoops = draft.openLoops;
                recentExcerpt = draft.recentExcerpt;
                memoriesAdded += draft.memoriesAdded;
            }
            else {
                const fallback = recentEpisodes[0]?.summary || turns.slice(-3).map((t) => t.content.slice(0, 80)).join('；');
                summary = (fallback || summary).slice(0, 700);
            }
        }
        // Rotate DSH agent/session ID (avoid duplicate onBeforeDropSession flush)
        const { previousSessionId, nextSessionId } = await this.options.manager.remove(scope, peerId, {
            skipBeforeDrop: true,
        });
        const now = Date.now();
        const handover = this.options.runtime.memory.saveHandover({
            conversationKey: convKey,
            conversationLabel: label,
            scope,
            peerId,
            summary,
            ongoingTopics,
            openLoops,
            recentExcerpt,
            previousSessionId,
            newSessionId: nextSessionId,
            reason,
            messageCount: metrics.effectiveMessages,
            tokenCount: metrics.liveTokens,
            rotatedAt: now,
        });
        if (summary.trim()) {
            this.options.runtime.memory.recordHandoverEpisode({
                conversationKey: convKey,
                conversationLabel: label,
                scope,
                peerId,
                summary: `[会话翻篇归档] ${summary}`,
                topics: ongoingTopics,
                rawExcerpt: recentExcerpt,
                sourceSessionId: previousSessionId,
                occurredAt: now,
            });
        }
        await this.options.runtime.state.observeConversation({
            appId: this.options.runtime.appId,
            scope,
            peerId,
            sessionId: nextSessionId,
            seenAt: conv?.lastSeenAt ?? now,
        }).catch(() => { });
        if (settings.rotation.notifyOnRotate &&
            reason !== 'manual_command' &&
            reason !== 'manual_ui' &&
            this.options.sendNotice) {
            await this.options.sendNotice(scope, peerId, '刚把前面聊的重点记进脑子里并新开了一段轻量会话，我们接着聊~').catch(() => { });
        }
        this.options.logger.info(`[session-rotator] rotated ${convKey} (${reason}): ${previousSessionId} -> ${nextSessionId}, memories+${memoriesAdded}`);
        return {
            rotated: true,
            conversationKey: convKey,
            scope,
            peerId,
            previousSessionId,
            newSessionId: nextSessionId,
            reason,
            memoriesAdded,
            handover,
        };
    }
    async rotateAllActive(reason = 'manual_ui') {
        if (!this.options.runtime.appId)
            return { rotatedCount: 0, results: [] };
        const targets = new Map();
        for (const conv of this.options.runtime.state.conversations(this.options.runtime.appId)) {
            if (conv.active === false)
                continue;
            targets.set(`${conv.scope}:${conv.peerId}`, { scope: conv.scope, peerId: conv.peerId });
        }
        for (const rec of this.options.manager.listSessionRecords()) {
            targets.set(`${rec.scope}:${rec.peerId}`, { scope: rec.scope, peerId: rec.peerId });
        }
        const results = [];
        for (const { scope, peerId } of targets.values()) {
            const metrics = this.getMetrics(scope, peerId);
            if (!metrics.hasActivity && !metrics.liveRecord)
                continue;
            const res = await this.rotateConversation(scope, peerId, reason, { force: true });
            results.push(res);
        }
        return {
            rotatedCount: results.filter((r) => r.rotated).length,
            results,
        };
    }
}
//# sourceMappingURL=session-rotator.js.map
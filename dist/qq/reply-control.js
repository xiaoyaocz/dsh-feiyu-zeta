const PASSIVE_LIMIT = 5;
const MSG_TTL_MS = 55 * 60 * 1000;
const CACHE_MAX = 500;
export class ReplyLimiter {
    budgets = new Map();
    recordAvailable(msgId) {
        if (!msgId)
            return;
        this.prune();
        if (!this.budgets.has(msgId)) {
            this.budgets.set(msgId, { msgId, used: 0, createdAt: Date.now() });
        }
    }
    canUseMsgId(msgId) {
        if (!msgId)
            return false;
        this.prune();
        const entry = this.budgets.get(msgId);
        if (!entry)
            return true;
        return entry.used < PASSIVE_LIMIT;
    }
    consume(msgId) {
        if (!msgId)
            return false;
        this.prune();
        const existing = this.budgets.get(msgId) ?? { msgId, used: 0, createdAt: Date.now() };
        if (existing.used >= PASSIVE_LIMIT)
            return false;
        existing.used += 1;
        this.budgets.set(msgId, existing);
        return true;
    }
    prune() {
        const now = Date.now();
        for (const [key, value] of this.budgets) {
            if (now - value.createdAt > MSG_TTL_MS || this.budgets.size > CACHE_MAX) {
                this.budgets.delete(key);
            }
        }
    }
}
export class TargetCache {
    latestMsg = new Map();
    latestEvent = new Map();
    key(scope, targetId) {
        return `${scope}:${targetId}`;
    }
    cacheMsgId(scope, targetId, msgId) {
        if (!msgId)
            return;
        this.latestMsg.set(this.key(scope, targetId), { id: msgId, at: Date.now() });
    }
    cacheEventId(scope, targetId, eventId) {
        if (!eventId)
            return;
        this.latestEvent.set(this.key(scope, targetId), { id: eventId, at: Date.now() });
    }
    resolve(target, limiter) {
        const key = this.key(target.scope, target.targetId);
        const now = Date.now();
        if (target.msgId && (!limiter || limiter.canUseMsgId(target.msgId))) {
            return target;
        }
        const cachedMsg = this.latestMsg.get(key);
        if (cachedMsg && now - cachedMsg.at < MSG_TTL_MS && (!limiter || limiter.canUseMsgId(cachedMsg.id))) {
            return { scope: target.scope, targetId: target.targetId, msgId: cachedMsg.id };
        }
        const cachedEvent = this.latestEvent.get(key);
        if (cachedEvent && now - cachedEvent.at < MSG_TTL_MS) {
            return { scope: target.scope, targetId: target.targetId, eventId: cachedEvent.id };
        }
        return { scope: target.scope, targetId: target.targetId };
    }
}
export function chunkMarkdownText(text, limit) {
    const maxLen = Math.max(200, limit);
    const trimmed = text.trim();
    if (!trimmed)
        return [];
    if (trimmed.length <= maxLen)
        return [trimmed];
    const chunks = [];
    let remaining = trimmed;
    let openFence;
    while (remaining.length > maxLen) {
        const window = remaining.slice(0, maxLen - 16);
        let cut = window.lastIndexOf('\n\n');
        if (cut < maxLen * 0.45)
            cut = window.lastIndexOf('\n');
        if (cut < maxLen * 0.35)
            cut = window.lastIndexOf(' ');
        if (cut < maxLen * 0.25)
            cut = maxLen - 16;
        let piece = remaining.slice(0, cut).trimEnd();
        if (openFence)
            piece = `${openFence}\n${piece}`;
        const lines = piece.split('\n');
        let nextFence = openFence;
        for (const line of lines) {
            const m = line.match(/^(`{3,})(.*)$/);
            if (m) {
                if (nextFence)
                    nextFence = undefined;
                else
                    nextFence = m[0];
            }
        }
        if (nextFence) {
            piece = `${piece}\n\`\`\``;
        }
        chunks.push(piece);
        openFence = nextFence;
        remaining = remaining.slice(cut).trimStart();
    }
    if (remaining) {
        chunks.push(openFence ? `${openFence}\n${remaining}` : remaining);
    }
    return chunks.filter(Boolean);
}
//# sourceMappingURL=reply-control.js.map
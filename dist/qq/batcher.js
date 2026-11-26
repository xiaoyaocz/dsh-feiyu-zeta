const DEFAULT_TIMING = {
    c2cWaitMs: 1500,
    c2cMaxWaitMs: 5000,
    groupWaitMs: 2500,
    groupMentionWaitMs: 1500,
    groupMaxWaitMs: 8000,
};
export class InboundBatcher {
    options;
    buckets = new Map();
    constructor(options) {
        this.options = options;
    }
    resolveTiming(entries) {
        const base = this.options.debounceMs !== undefined
            ? {
                c2cWaitMs: this.options.debounceMs,
                c2cMaxWaitMs: DEFAULT_TIMING.c2cMaxWaitMs,
                groupWaitMs: Math.max(800, this.options.debounceMs),
                groupMentionWaitMs: this.options.debounceMs,
                groupMaxWaitMs: DEFAULT_TIMING.groupMaxWaitMs,
            }
            : { ...DEFAULT_TIMING };
        const override = this.options.resolveTiming?.();
        if (override) {
            if (typeof override.c2cWaitMs === 'number' && Number.isFinite(override.c2cWaitMs))
                base.c2cWaitMs = override.c2cWaitMs;
            if (typeof override.c2cMaxWaitMs === 'number' && Number.isFinite(override.c2cMaxWaitMs))
                base.c2cMaxWaitMs = override.c2cMaxWaitMs;
            if (typeof override.groupWaitMs === 'number' && Number.isFinite(override.groupWaitMs))
                base.groupWaitMs = override.groupWaitMs;
            if (typeof override.groupMentionWaitMs === 'number' && Number.isFinite(override.groupMentionWaitMs)) {
                base.groupMentionWaitMs = override.groupMentionWaitMs;
            }
            if (typeof override.groupMaxWaitMs === 'number' && Number.isFinite(override.groupMaxWaitMs))
                base.groupMaxWaitMs = override.groupMaxWaitMs;
        }
        const firstScope = entries[0]?.item.scope ?? 'group';
        if (firstScope === 'c2c') {
            return {
                waitMs: Math.max(0, base.c2cWaitMs),
                maxWaitMs: Math.max(0, base.c2cMaxWaitMs),
            };
        }
        const anyMentioned = entries.some((entry) => entry.item.mentionedBot);
        return {
            waitMs: Math.max(0, anyMentioned ? base.groupMentionWaitMs : base.groupWaitMs),
            maxWaitMs: Math.max(0, base.groupMaxWaitMs),
        };
    }
    scheduleFlush(key, bucket, now = Date.now()) {
        if (bucket.timer) {
            clearTimeout(bucket.timer);
            bucket.timer = undefined;
        }
        if (bucket.processing || !bucket.entries.length)
            return;
        const { waitMs, maxWaitMs } = this.resolveTiming(bucket.entries);
        let delay = 0;
        if (waitMs > 0) {
            const firstAt = bucket.entries[0].enqueuedAt;
            const lastAt = bucket.entries[bucket.entries.length - 1].enqueuedAt;
            const remainingQuiet = Math.max(0, waitMs - Math.max(0, now - lastAt));
            const remainingMax = Math.max(0, maxWaitMs - Math.max(0, now - firstAt));
            delay = Math.min(remainingQuiet, remainingMax);
        }
        bucket.timer = setTimeout(() => {
            bucket.timer = undefined;
            void this.flushKey(key);
        }, delay);
    }
    enqueue(item) {
        const key = `${item.scope}:${item.peerId}`;
        let bucket = this.buckets.get(key);
        if (!bucket) {
            bucket = { entries: [], processing: false, waiters: [] };
            this.buckets.set(key, bucket);
        }
        const maxQueue = Math.max(1, this.options.maxQueue ?? 20);
        if (bucket.entries.length >= maxQueue) {
            return { accepted: false, reason: '当前会话消息排队过多，请稍后再发' };
        }
        const now = Date.now();
        bucket.entries.push({ item, enqueuedAt: now });
        if (!bucket.processing) {
            this.scheduleFlush(key, bucket, now);
        }
        return { accepted: true };
    }
    takePendingPrefix(key, predicate) {
        const bucket = this.buckets.get(key);
        if (!bucket || !bucket.entries.length)
            return [];
        let count = 0;
        while (count < bucket.entries.length && predicate(bucket.entries[count].item)) {
            count += 1;
        }
        if (count === 0)
            return [];
        const taken = bucket.entries.splice(0, count);
        return taken.map((entry) => entry.item);
    }
    async flushKey(key) {
        const bucket = this.buckets.get(key);
        if (!bucket || bucket.processing || !bucket.entries.length)
            return;
        if (bucket.timer) {
            clearTimeout(bucket.timer);
            bucket.timer = undefined;
        }
        bucket.processing = true;
        try {
            const taken = bucket.entries.splice(0, bucket.entries.length);
            const items = taken.map((entry) => entry.item);
            const last = items[items.length - 1];
            await this.options.onBatch({
                key,
                scope: last.scope,
                peerId: last.peerId,
                items,
                replyTarget: last.replyTarget,
            });
        }
        catch (error) {
            this.options.logger?.error(`[qq/batcher] 批处理失败 (${key}): ${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            bucket.processing = false;
            const waiters = bucket.waiters.splice(0, bucket.waiters.length);
            for (const resolveWait of waiters)
                resolveWait();
            if (bucket.entries.length > 0) {
                this.scheduleFlush(key, bucket);
            }
            else if (!bucket.timer) {
                this.buckets.delete(key);
            }
        }
    }
    async drain() {
        while (true) {
            const pending = [];
            for (const [key, bucket] of [...this.buckets.entries()]) {
                if (bucket.timer) {
                    clearTimeout(bucket.timer);
                    bucket.timer = undefined;
                }
                if (bucket.processing) {
                    pending.push(new Promise((r) => bucket.waiters.push(r)));
                }
                else if (bucket.entries.length > 0) {
                    pending.push(this.flushKey(key));
                }
            }
            if (!pending.length)
                break;
            await Promise.all(pending);
        }
    }
    dispose() {
        for (const bucket of this.buckets.values()) {
            if (bucket.timer)
                clearTimeout(bucket.timer);
            bucket.entries.length = 0;
        }
        this.buckets.clear();
    }
}
//# sourceMappingURL=batcher.js.map
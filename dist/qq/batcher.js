export class InboundBatcher {
    options;
    buckets = new Map();
    constructor(options) {
        this.options = options;
    }
    enqueue(item) {
        const key = `${item.scope}:${item.peerId}`;
        let bucket = this.buckets.get(key);
        if (!bucket) {
            bucket = { items: [], processing: false, waiters: [] };
            this.buckets.set(key, bucket);
        }
        const maxQueue = Math.max(1, this.options.maxQueue ?? 20);
        if (bucket.items.length >= maxQueue) {
            return { accepted: false, reason: '当前会话消息排队过多，请稍后再发' };
        }
        bucket.items.push(item);
        if (bucket.timer)
            clearTimeout(bucket.timer);
        const delay = item.mentionedBot || item.scope === 'c2c'
            ? (this.options.debounceMs ?? 450)
            : Math.max(800, this.options.debounceMs ?? 450);
        bucket.timer = setTimeout(() => {
            bucket.timer = undefined;
            void this.flushKey(key);
        }, delay);
        return { accepted: true };
    }
    async flushKey(key) {
        const bucket = this.buckets.get(key);
        if (!bucket || bucket.processing || !bucket.items.length)
            return;
        bucket.processing = true;
        try {
            while (bucket.items.length > 0) {
                const items = bucket.items.splice(0, bucket.items.length);
                const last = items[items.length - 1];
                await this.options.onBatch({
                    key,
                    scope: last.scope,
                    peerId: last.peerId,
                    items,
                    replyTarget: last.replyTarget,
                });
            }
        }
        catch (error) {
            this.options.logger?.error(`[qq/batcher] 批处理失败 (${key}): ${error instanceof Error ? error.message : String(error)}`);
        }
        finally {
            bucket.processing = false;
            const waiters = bucket.waiters.splice(0, bucket.waiters.length);
            for (const resolveWait of waiters)
                resolveWait();
            if (!bucket.items.length && !bucket.timer) {
                this.buckets.delete(key);
            }
        }
    }
    async drain() {
        const pending = [];
        for (const [key, bucket] of this.buckets) {
            if (bucket.timer) {
                clearTimeout(bucket.timer);
                bucket.timer = undefined;
            }
            if (bucket.processing) {
                pending.push(new Promise((r) => bucket.waiters.push(r)));
            }
            else if (bucket.items.length) {
                pending.push(this.flushKey(key));
            }
        }
        await Promise.all(pending);
    }
    dispose() {
        for (const bucket of this.buckets.values()) {
            if (bucket.timer)
                clearTimeout(bucket.timer);
            bucket.items.length = 0;
        }
        this.buckets.clear();
    }
}
//# sourceMappingURL=batcher.js.map
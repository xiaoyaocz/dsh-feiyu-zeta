export class IdleEvictor {
    sessions;
    timeoutMs;
    onEvict;
    timer;
    constructor(sessions, timeoutMs, onEvict) {
        this.sessions = sessions;
        this.timeoutMs = timeoutMs;
        this.onEvict = onEvict;
        const interval = Math.max(10_000, Math.min(60_000, Math.floor(timeoutMs / 4) || 30_000));
        this.timer = setInterval(() => this.sweep(), interval);
        this.timer.unref?.();
    }
    sweep() {
        if (this.timeoutMs <= 0)
            return;
        const cutoff = Date.now() - this.timeoutMs;
        for (const [key, record] of [...this.sessions.entries()]) {
            if (record.agent.status !== 'idle')
                continue;
            if (record.lastActivity < cutoff) {
                this.onEvict(key, record);
            }
        }
    }
    dispose() {
        clearInterval(this.timer);
    }
}
//# sourceMappingURL=idle-evictor.js.map
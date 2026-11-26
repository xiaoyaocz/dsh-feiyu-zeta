import type { SessionRecord } from './session-types.ts';

export class IdleEvictor {
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(
    private readonly sessions: Map<string, SessionRecord>,
    private readonly timeoutMs: number,
    private readonly onEvict: (key: string, record: SessionRecord) => void,
  ) {
    const interval = Math.max(10_000, Math.min(60_000, Math.floor(timeoutMs / 4) || 30_000));
    this.timer = setInterval(() => this.sweep(), interval);
    this.timer.unref?.();
  }

  private sweep(): void {
    if (this.timeoutMs <= 0) return;
    const cutoff = Date.now() - this.timeoutMs;
    for (const [key, record] of [...this.sessions.entries()]) {
      if (record.agent.status !== 'idle') continue;
      if (record.lastActivity < cutoff) {
        this.onEvict(key, record);
      }
    }
  }

  dispose(): void {
    clearInterval(this.timer);
  }
}

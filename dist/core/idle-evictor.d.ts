import type { SessionRecord } from './session-types.ts';
export declare class IdleEvictor {
    private readonly sessions;
    private readonly timeoutMs;
    private readonly onEvict;
    private readonly timer;
    constructor(sessions: Map<string, SessionRecord>, timeoutMs: number, onEvict: (key: string, record: SessionRecord) => void);
    private sweep;
    dispose(): void;
}
//# sourceMappingURL=idle-evictor.d.ts.map
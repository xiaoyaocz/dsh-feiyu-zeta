import type { Context } from '@deepseek-ai/cordis';
import type { MemoryEngine } from './engine.ts';
export interface MemoryToolRuntime {
    readonly ctx: Context;
    readonly engine: MemoryEngine;
    requireWritable(): void;
    assertMemoryEnabled(): void;
    recallScopeFor(agent: unknown): {
        scope: 'c2c' | 'group' | 'life';
        peerId: string;
        conversationKey: string;
        speakerPersonIds: string[];
        sharePrivateAcrossChats: boolean;
    };
}
export declare function registerMemoryTools(runtime: MemoryToolRuntime): void;
//# sourceMappingURL=tools.d.ts.map
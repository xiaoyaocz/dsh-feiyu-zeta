import type { Context } from '@deepseek-ai/cordis';
import type { DshAgent } from './session-types.ts';
export interface ChildCompletionService {
    drainChildren?(parent: unknown, ids?: readonly string[]): Promise<void>;
    hasPendingChildren?(parent: unknown): boolean;
    whenChildrenIdle?(parent: unknown, signal?: AbortSignal): Promise<void>;
}
export declare function findChildCompletionService(agentCtx?: Context, rootCtx?: Context): ChildCompletionService | undefined;
export declare function waitForTaskCompletion(agent: DshAgent, children?: ChildCompletionService, signal?: AbortSignal): Promise<void>;
//# sourceMappingURL=task-completion.d.ts.map
import type { Context } from '@deepseek-ai/cordis';
import type { DshAgent } from './session-types.ts';

export interface ChildCompletionService {
  drainChildren?(parent: unknown, ids?: readonly string[]): Promise<void>;
  hasPendingChildren?(parent: unknown): boolean;
  whenChildrenIdle?(parent: unknown, signal?: AbortSignal): Promise<void>;
}

export function findChildCompletionService(
  agentCtx?: Context,
  rootCtx?: Context,
): ChildCompletionService | undefined {
  for (const ctx of [agentCtx, rootCtx]) {
    if (!ctx) continue;
    try {
      const svc = ctx.get('subagents' as never) as ChildCompletionService | undefined;
      if (svc) return svc;
    } catch {
      // Optional service
    }
  }
  return undefined;
}

export async function waitForTaskCompletion(
  agent: DshAgent,
  children?: ChildCompletionService,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  await agent.whenIdle();
  if (signal?.aborted) return;
  if (children?.whenChildrenIdle) {
    await children.whenChildrenIdle(agent, signal);
    if (!signal?.aborted) await agent.whenIdle();
  }
}

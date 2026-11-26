export function findChildCompletionService(agentCtx, rootCtx) {
    for (const ctx of [agentCtx, rootCtx]) {
        if (!ctx)
            continue;
        try {
            const svc = ctx.get('subagents');
            if (svc)
                return svc;
        }
        catch {
            // Optional service
        }
    }
    return undefined;
}
export async function waitForTaskCompletion(agent, children, signal) {
    if (signal?.aborted)
        return;
    await agent.whenIdle();
    if (signal?.aborted)
        return;
    if (children?.whenChildrenIdle) {
        await children.whenChildrenIdle(agent, signal);
        if (!signal?.aborted)
            await agent.whenIdle();
    }
}
//# sourceMappingURL=task-completion.js.map
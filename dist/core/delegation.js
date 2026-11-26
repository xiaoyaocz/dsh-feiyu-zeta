const SUBAGENT_FORBIDDEN_FOR_CHILD = new Set([
    'subagent',
    'subagent_fork',
    'send_message',
    'interrupt_agent',
    'list_agents',
    'qq_send',
    'meme_send',
    'qq_send_file',
    'voice_send',
    'memory_remember',
    'memory_forget',
    'person_update',
    'identity_update',
    'mood_set',
    'settings_update',
    'zeta_settings_update',
]);
const agentId = (agent) => agent?.session?.id ??
    agent?.id ??
    '';
export class DelegationRegistry {
    options;
    children = new Map();
    byRoot = new Map();
    constructor(options) {
        this.options = options;
    }
    has(agent) {
        const id = agentId(agent);
        return !!id && this.children.has(id);
    }
    owner(agent) {
        const id = agentId(agent);
        const entry = id ? this.children.get(id) : undefined;
        if (!entry)
            return undefined;
        return this.options.isCurrent(entry.root, entry.handle) ? entry.root : undefined;
    }
    signal(agent) {
        const id = agentId(agent);
        return id ? this.children.get(id)?.controller.signal : undefined;
    }
    created(child) {
        const childId = agentId(child);
        if (!childId || this.options.isProtectedRoot(childId))
            return;
        for (const rootId of this.byRoot.keys()) {
            const root = this.options.getAgent(rootId);
            if (!root)
                continue;
            if (this.options.isOwnedBy(childId, root)) {
                const lease = this.options.leaseFor(root);
                if (!lease || !this.options.isCurrent(root, lease.handle))
                    return;
                this.bindChild(childId, child, root, lease);
                return;
            }
        }
    }
    bindChild(childId, child, root, lease) {
        const controller = new AbortController();
        const onAbort = () => controller.abort(lease.signal.reason);
        lease.signal.addEventListener('abort', onAbort, { once: true });
        if (lease.signal.aborted)
            controller.abort(lease.signal.reason);
        this.children.set(childId, { root, handle: lease.handle, controller });
        const rid = agentId(root);
        const set = this.byRoot.get(rid) ?? new Set();
        set.add(childId);
        this.byRoot.set(rid, set);
        this.options.onAdopt(child);
    }
    disposed(child) {
        const childId = agentId(child);
        if (!childId)
            return;
        const entry = this.children.get(childId);
        if (!entry)
            return;
        this.children.delete(childId);
        const rid = agentId(entry.root);
        this.byRoot.get(rid)?.delete(childId);
    }
    denial(agent, name, args, _signal) {
        if (this.has(agent)) {
            if (!this.owner(agent))
                return '父请求已结束，子任务权限已失效。';
            if (SUBAGENT_FORBIDDEN_FOR_CHILD.has(name)) {
                return `子代理不能直接调用 ${name}，请将结果整理后交回主对话。`;
            }
            return undefined;
        }
        const rid = agentId(agent);
        if (name === 'subagent' || name === 'subagent_fork') {
            const lease = this.options.leaseFor(agent);
            if (!lease)
                return '当前回合尚未就绪，暂不能创建子代理。';
            if (!this.byRoot.has(rid))
                this.byRoot.set(rid, new Set());
            const cwd = args?.cwd;
            if (typeof cwd === 'string' && cwd && this.options.cwdDenial) {
                return this.options.cwdDenial(agent, cwd);
            }
        }
        if ((name === 'send_message' || name === 'interrupt_agent') && args && typeof args === 'object') {
            const targetId = args.agent_id;
            if (typeof targetId === 'string' && targetId) {
                const entry = this.children.get(targetId);
                if (!entry || agentId(entry.root) !== rid || !this.options.isCurrent(entry.root, entry.handle)) {
                    return '只能操作当前请求自己创建的子代理。';
                }
            }
        }
        return undefined;
    }
    async run(agent, _name, _args, fn, signal) {
        signal?.throwIfAborted();
        if (!this.has(agent)) {
            const rid = agentId(agent);
            if (rid && !this.byRoot.has(rid) && this.options.leaseFor(agent)) {
                this.byRoot.set(rid, new Set());
            }
        }
        return await fn();
    }
    filterList(parent, result) {
        const rid = agentId(parent);
        const owned = this.byRoot.get(rid) ?? new Set();
        if (!result || typeof result !== 'object')
            return result;
        const obj = result;
        if (obj.value && typeof obj.value === 'object' && Array.isArray(obj.value.agents)) {
            const filtered = obj.value.agents.filter((a) => owned.has(a.sessionId ?? a.id ?? ''));
            return { ...obj, value: { ...obj.value, agents: filtered } };
        }
        return result;
    }
    async revoke(root, handle) {
        const rid = agentId(root);
        const ids = [...(this.byRoot.get(rid) ?? [])];
        const matching = [];
        for (const id of ids) {
            const entry = this.children.get(id);
            if (!entry)
                continue;
            if (handle && entry.handle !== handle)
                continue;
            entry.controller.abort(new Error('parent request ended'));
            this.children.delete(id);
            this.byRoot.get(rid)?.delete(id);
            matching.push(id);
            const child = this.options.getAgent(id);
            child?.cancel?.({ kind: 'user' });
        }
        if (matching.length && this.options.drainChildren) {
            await this.options.drainChildren(root, matching);
        }
    }
}
//# sourceMappingURL=delegation.js.map
import type { DshAgent } from './session-types.ts';

export interface DelegationLease {
  handle: string;
  signal: AbortSignal;
}

export interface DelegationOptions {
  getAgent: (id: string) => unknown;
  isOwnedBy: (id: string, parent: unknown) => boolean;
  leaseFor: (root: unknown) => DelegationLease | undefined;
  isProtectedRoot: (id: string) => boolean;
  isCurrent: (root: unknown, handle: string) => boolean;
  onAdopt: (child: unknown) => void;
  drainChildren?: (parent: unknown, ids: readonly string[]) => Promise<void>;
  cwdDenial?: (root: unknown, cwd: string) => string | undefined;
}

interface ChildOwnership {
  root: unknown;
  handle: string;
  controller: AbortController;
}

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

const agentId = (agent: unknown): string =>
  (agent as { session?: { id?: string }; id?: string } | undefined)?.session?.id ??
  (agent as { id?: string } | undefined)?.id ??
  '';

export class DelegationRegistry {
  private readonly children = new Map<string, ChildOwnership>();
  private readonly byRoot = new Map<string, Set<string>>();

  constructor(private readonly options: DelegationOptions) {}

  has(agent: unknown): boolean {
    const id = agentId(agent);
    return !!id && this.children.has(id);
  }

  owner(agent: unknown): unknown | undefined {
    const id = agentId(agent);
    const entry = id ? this.children.get(id) : undefined;
    if (!entry) return undefined;
    return this.options.isCurrent(entry.root, entry.handle) ? entry.root : undefined;
  }

  signal(agent: unknown): AbortSignal | undefined {
    const id = agentId(agent);
    return id ? this.children.get(id)?.controller.signal : undefined;
  }

  created(child: unknown): void {
    const childId = agentId(child);
    if (!childId || this.options.isProtectedRoot(childId)) return;
    for (const rootId of this.byRoot.keys()) {
      const root = this.options.getAgent(rootId);
      if (!root) continue;
      if (this.options.isOwnedBy(childId, root)) {
        const lease = this.options.leaseFor(root);
        if (!lease || !this.options.isCurrent(root, lease.handle)) return;
        this.bindChild(childId, child, root, lease);
        return;
      }
    }
  }

  private bindChild(childId: string, child: unknown, root: unknown, lease: DelegationLease): void {
    const controller = new AbortController();
    const onAbort = () => controller.abort(lease.signal.reason);
    lease.signal.addEventListener('abort', onAbort, { once: true });
    if (lease.signal.aborted) controller.abort(lease.signal.reason);
    this.children.set(childId, { root, handle: lease.handle, controller });
    const rid = agentId(root);
    const set = this.byRoot.get(rid) ?? new Set<string>();
    set.add(childId);
    this.byRoot.set(rid, set);
    this.options.onAdopt(child);
  }

  disposed(child: unknown): void {
    const childId = agentId(child);
    if (!childId) return;
    const entry = this.children.get(childId);
    if (!entry) return;
    this.children.delete(childId);
    const rid = agentId(entry.root);
    this.byRoot.get(rid)?.delete(childId);
  }

  denial(agent: unknown, name: string, args: unknown, _signal?: AbortSignal): string | undefined {
    if (this.has(agent)) {
      if (!this.owner(agent)) return '父请求已结束，子任务权限已失效。';
      if (SUBAGENT_FORBIDDEN_FOR_CHILD.has(name)) {
        return `子代理不能直接调用 ${name}，请将结果整理后交回主对话。`;
      }
      return undefined;
    }

    const rid = agentId(agent);
    if (name === 'subagent' || name === 'subagent_fork') {
      const lease = this.options.leaseFor(agent);
      if (!lease) return '当前回合尚未就绪，暂不能创建子代理。';
      if (!this.byRoot.has(rid)) this.byRoot.set(rid, new Set());
      const cwd = (args as { cwd?: unknown } | undefined)?.cwd;
      if (typeof cwd === 'string' && cwd && this.options.cwdDenial) {
        return this.options.cwdDenial(agent, cwd);
      }
    }

    if ((name === 'send_message' || name === 'interrupt_agent') && args && typeof args === 'object') {
      const targetId = (args as { agent_id?: unknown }).agent_id;
      if (typeof targetId === 'string' && targetId) {
        const entry = this.children.get(targetId);
        if (!entry || agentId(entry.root) !== rid || !this.options.isCurrent(entry.root, entry.handle)) {
          return '只能操作当前请求自己创建的子代理。';
        }
      }
    }

    return undefined;
  }

  async run<T>(
    agent: unknown,
    _name: string,
    _args: unknown,
    fn: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted();
    if (!this.has(agent)) {
      const rid = agentId(agent);
      if (rid && !this.byRoot.has(rid) && this.options.leaseFor(agent)) {
        this.byRoot.set(rid, new Set());
      }
    }
    return await fn();
  }

  filterList(parent: unknown, result: unknown): unknown {
    const rid = agentId(parent);
    const owned = this.byRoot.get(rid) ?? new Set<string>();
    if (!result || typeof result !== 'object') return result;
    const obj = result as { value?: unknown; content?: unknown[] };
    if (obj.value && typeof obj.value === 'object' && Array.isArray((obj.value as { agents?: unknown[] }).agents)) {
      const filtered = (obj.value as { agents: Array<{ id?: string; sessionId?: string }> }).agents.filter(
        (a) => owned.has(a.sessionId ?? a.id ?? ''),
      );
      return { ...obj, value: { ...(obj.value as Record<string, unknown>), agents: filtered } };
    }
    return result;
  }

  async revoke(root: unknown, handle?: string): Promise<void> {
    const rid = agentId(root);
    const ids = [...(this.byRoot.get(rid) ?? [])];
    const matching: string[] = [];
    for (const id of ids) {
      const entry = this.children.get(id);
      if (!entry) continue;
      if (handle && entry.handle !== handle) continue;
      entry.controller.abort(new Error('parent request ended'));
      this.children.delete(id);
      this.byRoot.get(rid)?.delete(id);
      matching.push(id);
      const child = this.options.getAgent(id) as DshAgent | undefined;
      child?.cancel?.({ kind: 'user' });
    }
    if (matching.length && this.options.drainChildren) {
      await this.options.drainChildren(root, matching);
    }
  }
}

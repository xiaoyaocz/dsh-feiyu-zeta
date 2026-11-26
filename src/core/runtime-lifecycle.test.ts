import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryEngine } from '../memory/engine.ts';
import { CompanionRuntime } from './runtime.ts';
import { CompanionState, isDomainClosedError } from './state.ts';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length) {
    cleanups.pop()!();
  }
});

function createRealDomainFacility(options?: { failNextLoad?: boolean }) {
  const tables = new Map<string, Map<string, unknown>>();
  let failOnce = options?.failNextLoad === true;

  const unit = {
    async loadAll() {
      if (failOnce) {
        failOnce = false;
        throw new Error('injected load failure');
      }
      const out: Record<string, Record<string, unknown>> = {};
      for (const [t, map] of tables) {
        out[t] = Object.fromEntries([...map.entries()].map(([k, v]) => [k, structuredClone(v)]));
      }
      return { tables: out, global: null };
    },
    async putRecord(table: string, key: string, value: unknown) {
      let map = tables.get(table);
      if (!map) {
        map = new Map();
        tables.set(table, map);
      }
      map.set(key, structuredClone(value));
    },
    async deleteRecord(table: string, key: string) {
      tables.get(table)?.delete(key);
    },
    async close() {},
  };

  const facilityCtx = {
    storage: {
      backend: {
        get() {
          return {
            kv: {
              open: async (descriptor: { tables: string[] }) => {
                for (const t of descriptor.tables) {
                  if (!tables.has(t)) tables.set(t, new Map());
                }
                return unit;
              },
            },
          };
        },
      },
    },
    emit() {},
    logger: {
      info() {},
      warn() {},
      error() {},
      debug() {},
    },
  };

  return {
    facility: new DomainFacility(facilityCtx as never, { backend: 'mem', routes: {} } as never),
    unit,
  };
}

function createStrictAgentHost() {
  const sections = new Map<string, { text: string | (() => string) }>();
  const contexts = new Map<string, { text: string | (() => string) }>();
  const suppressors = new Set<symbol>();
  const agentGuards = new Set<(exec: { agent: unknown; name: string; arguments?: unknown; signal?: AbortSignal }) => string | undefined>();
  let presentationMode: string | undefined;

  const agentCtx = {
    systemPrompt: {
      section(def: { name: string; text: string | (() => string) }) {
        if (sections.has(def.name)) {
          throw new Error(`prompt section "${def.name}" is already registered`);
        }
        sections.set(def.name, def);
        return () => {
          sections.delete(def.name);
        };
      },
      context(def: { name: string; text: string | (() => string) }) {
        if (contexts.has(def.name)) {
          throw new Error(`prompt context "${def.name}" is already registered`);
        }
        contexts.set(def.name, def);
        return () => {
          contexts.delete(def.name);
        };
      },
      suppressRuntimeContext() {
        const token = Symbol();
        suppressors.add(token);
        return () => {
          suppressors.delete(token);
        };
      },
    },
    tools: {
      schemas() {
        return presentationMode === 'native' ? [{ name: 'read' }] : [{ name: 'run_code' }, { name: 'read' }];
      },
      presentAs(mode: 'native' | 'ptc') {
        if (presentationMode !== undefined) {
          throw new Error(`tools.presentAs("${mode}") conflicts with "${presentationMode}"`);
        }
        presentationMode = mode;
        return () => {
          presentationMode = undefined;
        };
      },
      guard(fn: (exec: { agent: unknown; name: string; arguments?: unknown; signal?: AbortSignal }) => string | undefined) {
        agentGuards.add(fn);
        return () => {
          agentGuards.delete(fn);
        };
      },
    },
    get() {
      return undefined;
    },
  } as unknown as Context;

  const agent = {
    id: 'session-live-1',
    status: 'idle' as const,
    session: {
      id: 'session-live-1',
      events: [] as Array<{ type: string; data?: Record<string, unknown> }>,
      append(type: string, data: Record<string, unknown>) {
        this.events.push({ type, data });
      },
    },
    ctx: agentCtx,
    cancel() {},
    async whenIdle() {},
    followup() {},
  };

  return {
    agent,
    agentCtx,
    sections,
    contexts,
    suppressors,
    agentGuards,
    getPresentationMode: () => presentationMode,
    renderAll() {
      const renderedSections = [...sections.values()].map((s) => (typeof s.text === 'function' ? s.text() : s.text));
      const renderedContexts = [...contexts.values()].map((c) => (typeof c.text === 'function' ? c.text() : c.text));
      return { renderedSections, renderedContexts };
    },
    runAgentGuards(name: string, args?: unknown) {
      for (const guard of [...agentGuards]) {
        const denial = guard({ agent, name, arguments: args });
        if (denial !== undefined) return denial;
      }
      return undefined;
    },
  };
}

function createPluginCtx(
  facility: DomainFacility,
  liveAgents: Map<string, ReturnType<typeof createStrictAgentHost>['agent']>,
) {
  const globalGuards = new Set<(exec: { agent: unknown; name: string; arguments?: unknown; signal?: AbortSignal }) => string | undefined>();
  const listeners = new Map<string, Set<(...args: unknown[]) => unknown>>();

  const ctx = {
    storageDomain: facility,
    agents: {
      get: (id: string) => liveAgents.get(id),
      isOwnedBy: () => false,
    },
    tools: {
      guard(fn: (exec: { agent: unknown; name: string; arguments?: unknown; signal?: AbortSignal }) => string | undefined) {
        globalGuards.add(fn);
        return () => {
          globalGuards.delete(fn);
        };
      },
      get: () => undefined,
    },
    get(name: string) {
      if (name === 'agents') return this.agents;
      return undefined;
    },
    on(event: string, fn: (...args: unknown[]) => unknown) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(fn);
      return () => {
        set!.delete(fn);
      };
    },
  } as unknown as Context;

  return {
    ctx,
    globalGuards,
    listeners,
    async dispatchPreStep(agent: unknown) {
      const registered = [...(listeners.get('agent/pre-step') ?? [])];
      let index = 0;
      const controller = new AbortController();
      const next = async (): Promise<unknown> => {
        const fn = registered[index++];
        if (!fn) return { kind: 'enter', messages: [] };
        return fn({ agent, signal: controller.signal }, next);
      };
      return next();
    },
    runGlobalGuards(agent: unknown, name: string, args?: unknown) {
      for (const guard of [...globalGuards]) {
        const denial = guard({ agent, name, arguments: args });
        if (denial !== undefined) return denial;
      }
      return undefined;
    },
  };
}

describe('core/runtime lifecycle & domain closed prevention', () => {
  it('detaches all agent-scoped and global hooks on dispose so hot-reload cleanly recomposes live agents', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-lifecycle-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));

    const { facility } = createRealDomainFacility();
    const host = createStrictAgentHost();
    const liveAgents = new Map([[host.agent.id, host.agent]]);

    const ctx1 = createPluginCtx(facility, liveAgents);
    const state1 = await CompanionState.open(ctx1.ctx);
    const memory = new MemoryEngine(join(dir, 'companion.db'));
    cleanups.push(() => memory.close());

    await state1.bind({
      key: 'qq:app-1:c2c:user-1',
      appId: 'app-1',
      scope: 'c2c',
      peerId: 'user-1',
      sessionId: host.agent.id,
      title: '私聊·阿哲',
    });

    const runtime1 = new CompanionRuntime(ctx1.ctx, state1, memory, 'app-1', dir);
    runtime1.install();
    runtime1.composeAgent(host.agentCtx, host.agent as never);

    expect(host.sections.size).toBe(1);
    expect(host.contexts.size).toBe(1);
    expect(host.suppressors.size).toBe(1);
    expect(host.agentGuards.size).toBe(1);
    expect(host.getPresentationMode()).toBe('native');
    expect(ctx1.globalGuards.size).toBe(1);
    expect(ctx1.listeners.get('agent/pre-step')?.size).toBe(1);

    // Simulate plugin unload/reload while host.agent stays alive
    runtime1.dispose();
    await state1.close();
    expect(state1.closed).toBe(true);
    expect(runtime1.disposed).toBe(true);

    expect(host.sections.size).toBe(0);
    expect(host.contexts.size).toBe(0);
    expect(host.suppressors.size).toBe(0);
    expect(host.agentGuards.size).toBe(0);
    expect(host.getPresentationMode()).toBeUndefined();
    expect(ctx1.globalGuards.size).toBe(0);
    expect(ctx1.listeners.get('agent/pre-step')?.size).toBe(0);

    // Next plugin load opens feiyu_companion_v1 again without `already-open` and recomposes live agent
    const ctx2 = createPluginCtx(facility, liveAgents);
    const state2 = await CompanionState.open(ctx2.ctx);
    await state2.updateIdentity({
      expected_revision: state2.identity.revision,
      reason: 'reload test',
      name: '新小肥鱼',
    });
    const workDir = mkdtempSync(join(tmpdir(), 'feiyu-lifecycle-work-'));
    cleanups.push(() => rmSync(workDir, { recursive: true, force: true }));
    const sampleFile = join(workDir, 'note.txt');
    writeFileSync(sampleFile, 'hello', 'utf8');
    const runtime2 = new CompanionRuntime(ctx2.ctx, state2, memory, 'app-1', dir);
    runtime2.configureFileRoots([workDir]);
    runtime2.install();
    runtime2.recomposeLiveAgents();

    expect(host.sections.size).toBe(1);
    expect(host.contexts.size).toBe(1);
    expect(host.suppressors.size).toBe(1);
    expect(host.agentGuards.size).toBe(1);
    expect(host.getPresentationMode()).toBe('native');

    const rendered = host.renderAll();
    expect(rendered.renderedSections[0]).toContain('新小肥鱼');
    expect(rendered.renderedContexts[0]).toContain('现在时间');
    expect(host.runAgentGuards('read', { file_path: sampleFile })).toBeUndefined();
    expect(ctx2.runGlobalGuards(host.agent, 'life_plan_next')).toContain('只有自主生活空间');
    await expect(ctx2.dispatchPreStep(host.agent)).resolves.toMatchObject({ kind: 'enter' });

    runtime2.dispose();
    await state2.close();
  });

  it('self-detaches and never throws closed-domain errors if DomainFacility closes externally first', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-ext-close-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));

    const { facility } = createRealDomainFacility();
    const host = createStrictAgentHost();
    const liveAgents = new Map([[host.agent.id, host.agent]]);
    const pluginCtx = createPluginCtx(facility, liveAgents);

    const state = await CompanionState.open(pluginCtx.ctx);
    const memory = new MemoryEngine(join(dir, 'companion.db'));
    cleanups.push(() => memory.close());

    await state.updateLife((cur) => ({ ...cur, sessionId: host.agent.id }));
    const runtime = new CompanionRuntime(pluginCtx.ctx, state, memory, 'app-1', dir);
    runtime.install();
    runtime.composeAgent(host.agentCtx, host.agent as never);

    // Close domain externally via facility (before runtime.dispose())
    await facility.closeAll();
    expect(state.closed).toBe(true);

    expect(() => runtime.isLifeAgent(host.agent)).not.toThrow();
    expect(runtime.isLifeAgent(host.agent)).toBe(false);
    expect(() => runtime.bindingFor(host.agent)).not.toThrow();
    expect(runtime.bindingFor(host.agent)).toBeUndefined();

    // Invoking leftover agent-scoped callbacks self-detaches cleanly without DomainError
    const rendered = host.renderAll();
    expect(rendered.renderedSections).toEqual(['']);
    expect(rendered.renderedContexts).toEqual([]);
    expect(host.runAgentGuards('read', { file_path: 'foo.txt' })).toBeUndefined();
    expect(pluginCtx.runGlobalGuards(host.agent, 'read', { file_path: 'foo.txt' })).toBeUndefined();
    await expect(pluginCtx.dispatchPreStep(host.agent)).resolves.toMatchObject({ kind: 'enter' });

    expect(host.sections.size).toBe(0);
    expect(host.contexts.size).toBe(0);
    expect(host.agentGuards.size).toBe(0);

    runtime.dispose();
  });

  it('closes the domain cleanly even if open fails partway or a queued write rejects', async () => {
    const { facility, unit } = createRealDomainFacility();
    const pluginCtx = createPluginCtx(facility, new Map());

    // 1. Rejected write on queue must still allow state.close() to close the domain
    const state = await CompanionState.open(pluginCtx.ctx);
    const origPut = unit.putRecord.bind(unit);
    unit.putRecord = async () => {
      throw new Error('disk full');
    };
    await expect(state.patchSettings({ name: 'bad-write' })).rejects.toThrow('disk full');
    unit.putRecord = origPut;
    await state.close();
    expect(state.closed).toBe(true);
    expect(facility.get('feiyu_companion_v1')).toBeUndefined();

    // 2. Error during CompanionState.open default-record initialization closes domain so reopen succeeds
    const { facility: f2, unit: u2 } = createRealDomainFacility();
    const pluginCtx2 = createPluginCtx(f2, new Map());
    const origPut2 = u2.putRecord.bind(u2);
    u2.putRecord = async () => {
      throw new Error('init write failed');
    };
    await expect(CompanionState.open(pluginCtx2.ctx)).rejects.toThrow('init write failed');
    expect(f2.get('feiyu_companion_v1')).toBeUndefined();

    u2.putRecord = origPut2;
    const reopened = await CompanionState.open(pluginCtx2.ctx);
    await reopened.close();

    expect(isDomainClosedError(new Error("domain 'feiyu_companion_v1' is closed"))).toBe(true);
    expect(isDomainClosedError({ name: 'DomainError', code: 'closed', message: 'closed' })).toBe(true);
    expect(isDomainClosedError(new Error('other error'))).toBe(false);
  });
});

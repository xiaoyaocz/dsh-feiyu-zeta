import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isJsonValue } from '@deepseek-ai/dsh-util-values';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { CompanionRuntime } from '../core/runtime.ts';
import { CompanionState } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { LifeCoordinator } from '../modules/life.ts';
import { registerConversationTools } from '../qq/conversations.ts';
import { registerJsonTool, toLosslessJson, toLosslessJsonObject } from './tool-output.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createFakeStorageDomain() {
  const data = new Map<string, Map<string, unknown>>();
  return {
    async open(spec: { tables: Record<string, unknown> }) {
      for (const name of Object.keys(spec.tables)) {
        if (!data.has(name)) data.set(name, new Map());
      }
      return {
        table(name: string) {
          const tbl = data.get(name)!;
          return {
            get: (k: string) => tbl.get(k),
            put: async (k: string, v: unknown) => { tbl.set(k, structuredClone(v)); },
            update: async (k: string, fn: (cur: unknown) => unknown) => {
              const next = structuredClone(fn(tbl.get(k)));
              tbl.set(k, next);
              return next;
            },
            entries: () => tbl.entries(),
            keys: () => tbl.keys(),
            delete: async (k: string) => { tbl.delete(k); },
          };
        },
        close: async () => {},
      };
    },
  };
}

describe('shared/tool-output lossless JSON', () => {
  it('sanitizes undefined properties, non-finite numbers, -0, Dates, sparse arrays, and cycles for DSH isJsonValue', () => {
    const rawWithUndefined = {
      ok: true,
      title: undefined,
      recentSessionExcerpt: undefined,
      count: -0,
      nanVal: Number.NaN,
      infVal: Number.POSITIVE_INFINITY,
      when: new Date('2026-11-26T15:00:00.000Z'),
      list: [1, undefined, 'x'],
      nested: { sourceSessionId: undefined, summary: 'hello' },
    };
    expect(isJsonValue(rawWithUndefined)).toBe(false);

    const sanitized = toLosslessJsonObject(rawWithUndefined);
    expect(isJsonValue(sanitized)).toBe(true);
    expect(Object.hasOwn(sanitized, 'title')).toBe(false);
    expect(Object.hasOwn(sanitized, 'recentSessionExcerpt')).toBe(false);
    expect(Object.is(sanitized.count, 0)).toBe(true);
    expect(sanitized.nanVal).toBeNull();
    expect(sanitized.infVal).toBeNull();
    expect(sanitized.when).toBe('2026-11-26T15:00:00.000Z');
    expect(sanitized.list).toEqual([1, null, 'x']);
    expect(sanitized.nested).toEqual({ summary: 'hello' });

    const cyclic: Record<string, unknown> = { ok: true };
    cyclic.self = cyclic;
    const cycOut = toLosslessJson(cyclic);
    expect(isJsonValue(cycOut)).toBe(true);
    expect(cycOut).toEqual({ ok: true, self: null });
  });

  it('produces DSH lossless JSON outputs from real life_update, qq_read_chat, and registerJsonTool tools', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-tool-json-'));
    tempDirs.push(dir);

    const registered = new Map<string, { execute: (args: any, exec: any) => Promise<unknown> }>();
    const ctx = {
      storageDomain: createFakeStorageDomain(),
      tools: {
        register(def: { name: string; execute: (args: any, exec: any) => Promise<unknown> }) {
          registered.set(def.name, def);
        },
        guard() { return () => {}; },
      },
      get(name: string) {
        if (name === 'tools') return this.tools;
        return undefined;
      },
      on() { return () => {}; },
    } as never;

    const state = await CompanionState.open(ctx);
    await state.patchSettings({ life: { enabled: true } });
    await state.updateLife((cur) => ({ ...cur, sessionId: 'life-json-test' }));
    const memory = new MemoryEngine(join(dir, 'memory.db'));
    const runtime = new CompanionRuntime(ctx, state, memory, 'app-json-1', dir);
    runtime.configureQQ(ConfigSchema({}));

    try {
      const life = new LifeCoordinator({
        ctx,
        runtime,
        logger: { info() {}, warn() {}, error() {}, debug() {} },
        composeSetup: async () => ({}),
      });
      life.registerTools();
      registerConversationTools(runtime, () => undefined);
      registerJsonTool(ctx, {
        name: 'custom_probe',
        description: 'probe',
        parameters: { type: 'object', properties: {} },
        execute: () => ({ a: 1, b: undefined }),
      });

      const lifeRes = await registered.get('life_update')!.execute(
        { focus: '看网页', summary: '逛了一圈' },
        { agent: {}, signal: new AbortController().signal },
      );
      expect(isJsonValue(lifeRes)).toBe(true);

      await state.observeConversation({
        appId: 'app-json-1',
        scope: 'c2c',
        peerId: 'friend-1',
        active: true,
      });
      memory.recordTurn({
        conversationKey: 'qq:app-json-1:c2c:friend-1',
        conversationLabel: '私聊 · friend-1',
        scope: 'c2c',
        peerId: 'friend-1',
        speakerPersonIds: [],
        userText: 'hi',
        assistantText: 'hello',
      });

      const readRes = await registered.get('qq_read_chat')!.execute(
        { target: 'c2c:friend-1' },
        { agent: { session: { id: state.life.sessionId ?? '' } }, signal: new AbortController().signal },
      );
      expect(isJsonValue(readRes)).toBe(true);

      const probeRes = await registered.get('custom_probe')!.execute({}, {});
      expect(isJsonValue(probeRes)).toBe(true);
      expect(probeRes).toEqual({ a: 1 });

      await life.dispose();
    } finally {
      memory.close();
    }
  });
});

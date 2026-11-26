import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigSchema } from '../config.ts';
import { ModelResolver } from './model-resolver.ts';

const tempDirs: string[] = [];
const prevDshHome = process.env.DSH_HOME;

afterEach(() => {
  if (prevDshHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = prevDshHome;
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const silentLogger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

describe('core/model-resolver', () => {
  it('auto-resolves from agentDefaultModel or llm.listModels when config model is unset', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-model-'));
    tempDirs.push(dataDir);
    process.env.DSH_HOME = dataDir;
    const config = ConfigSchema({});

    const ctxWithDefault = {
      get(service: string) {
        if (service === 'agentDefaultModel') {
          return { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-flash' }) };
        }
        return undefined;
      },
    } as never;

    const resolver1 = new ModelResolver(ctxWithDefault, config, silentLogger, dataDir);
    expect(await resolver1.resolveEffectiveRoute('life')).toEqual({
      provider: 'deepseek-account',
      model: 'deepseek-flash',
    });

    const ctxWithLlmOnly = {
      get(service: string) {
        if (service === 'llm') {
          return {
            listProviders: () => ['custom', 'deepseek-account'],
            listModels: async (provider: string) =>
              provider === 'deepseek-account'
                ? [{ id: 'deepseek-chat', name: 'DeepSeek Chat', inputModalities: ['text', 'image'] }]
                : [{ id: 'text-embedding-3', name: 'Embed' }],
          };
        }
        return undefined;
      },
    } as never;

    const resolver2 = new ModelResolver(ctxWithLlmOnly, config, silentLogger, dataDir);
    expect(await resolver2.resolveEffectiveRoute('life')).toEqual({
      provider: 'deepseek-account',
      model: 'deepseek-chat',
    });
    expect(await resolver2.resolveVisionRoute()).toEqual({
      provider: 'deepseek-account',
      model: 'deepseek-chat',
    });
  });

  it('discovers reasoning efforts, preserves supported thinking levels, and drops unsupported ones safely', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'feiyu-reasoning-'));
    tempDirs.push(dataDir);
    process.env.DSH_HOME = dataDir;
    const config = ConfigSchema({
      provider: 'deepseek-account',
      model: 'deepseek-chat',
      reasoningEffort: 'high',
    });

    const ctxWithCatalog = {
      get(service: string) {
        if (service === 'llm') {
          return {
            listProviders: () => ['deepseek-account'],
            listModels: async () => [{ id: 'deepseek-chat', name: 'DeepSeek Chat', inputModalities: ['text'] }],
            resolveModelInfo: async (_p: string, model: string) => ({
              id: model,
              reasoning: model === 'deepseek-chat'
                ? { efforts: [{ id: 'low', name: '低' }, { id: 'high', name: '高' }], defaultEffort: 'low' }
                : { efforts: [{ id: 'minimal', name: '极低' }] },
            }),
          };
        }
        return undefined;
      },
      sessionController: {
        modelCatalog: async () => ({
          default: { provider: 'deepseek-account', model: 'deepseek-chat' },
          groups: [
            {
              id: 'deepseek-account',
              models: [
                {
                  id: 'deepseek-chat',
                  name: 'DeepSeek Chat',
                  reasoning: {
                    efforts: [{ id: 'low', name: '低' }, { id: 'high', name: '高' }],
                    defaultEffort: 'low',
                  },
                },
                {
                  id: 'deepseek-lite',
                  name: 'DeepSeek Lite',
                  reasoning: { efforts: [] },
                },
              ],
            },
          ],
        }),
      },
    } as never;

    const resolver = new ModelResolver(ctxWithCatalog, config, silentLogger, dataDir);

    const models = await resolver.listModels();
    expect(models[0]?.reasoning?.efforts.map((e) => e.id)).toEqual(['low', 'high']);
    expect(models[0]?.reasoningKnown).toBe(true);

    // Configured supported effort is preserved
    expect(await resolver.resolveEffectiveRoute('s1')).toEqual({
      provider: 'deepseek-account',
      model: 'deepseek-chat',
      reasoningEffort: 'high',
    });

    // Switching to another model that doesn't support 'high' drops effort safely
    expect(
      await resolver.resolveEffectiveRoute('s1', {
        provider: 'deepseek-account',
        model: 'deepseek-other',
        reasoningEffort: 'high',
      }),
    ).toEqual({
      provider: 'deepseek-account',
      model: 'deepseek-other',
    });
  });
});

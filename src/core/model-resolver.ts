import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import yaml from 'js-yaml';
import type { ImQQBotConfig } from '../config.ts';
import { findProfileEntryValue } from '../setup/persist.ts';
import { getProfileDir, resolveDshHome } from '../shared/utils.ts';
import type { Logger } from '../types.ts';

export interface ModelRoute {
  provider: string;
  model: string;
}

export interface ModelEntry {
  provider: string;
  id: string;
  name: string;
  inputModalities?: readonly string[];
}

interface PrefsData {
  overrides: Record<string, ModelRoute>;
  sessionIds: Record<string, string>;
  presets: Record<string, string>;
}

const PREFERRED_PROVIDERS = ['deepseek-account', 'deepseek-official', 'deepseek'];

export class PrefsStore {
  private data: PrefsData = { overrides: {}, sessionIds: {}, presets: {} };

  constructor(private readonly filePath: string, private readonly logger?: Logger) {
    this.load();
  }

  private load(): void {
    try {
      if (!existsSync(this.filePath)) return;
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<PrefsData>;
      this.data = {
        overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
        sessionIds: parsed.sessionIds && typeof parsed.sessionIds === 'object' ? parsed.sessionIds : {},
        presets: parsed.presets && typeof parsed.presets === 'object' ? parsed.presets : {},
      };
    } catch (err) {
      this.logger?.warn(`model-prefs load failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
      renameSync(tmp, this.filePath);
    } catch (err) {
      this.logger?.warn(`model-prefs save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  getOverride(key: string): ModelRoute | undefined {
    return this.data.overrides[key];
  }

  setOverride(key: string, route: ModelRoute): void {
    this.data.overrides[key] = route;
    this.save();
  }

  clearOverride(key: string): void {
    delete this.data.overrides[key];
    this.save();
  }

  getSessionId(key: string): string | undefined {
    return this.data.sessionIds[key];
  }

  setSessionId(key: string, sessionId: string): void {
    this.data.sessionIds[key] = sessionId;
    this.save();
  }

  clearAllSessionIds(): string[] {
    const ids = Object.values(this.data.sessionIds).filter(Boolean);
    if (ids.length > 0) {
      this.data.sessionIds = {};
      this.save();
    }
    return ids;
  }

  getPreset(key: string): string | undefined {
    return this.data.presets[key];
  }

  setPreset(key: string, presetId: string): void {
    this.data.presets[key] = presetId;
    this.save();
  }

  clearPreset(key: string): void {
    delete this.data.presets[key];
    this.save();
  }

  snapshot(): PrefsData {
    return structuredClone(this.data);
  }
}

export function sharedPreferencesKey(appId: string): string {
  return `qqbot:${appId}:shared`;
}

function readSettingsFileModels(): { defaultRoute?: ModelRoute; models: ModelEntry[]; providers: string[] } {
  const models: ModelEntry[] = [];
  const providers: string[] = [];
  let defaultRoute: ModelRoute | undefined;

  const home = resolveDshHome();
  for (const fileName of ['settings.yaml', 'settings.yaml.imported']) {
    const fp = join(home, fileName);
    if (!existsSync(fp)) continue;
    try {
      const parsed = yaml.load(readFileSync(fp, 'utf8')) as Record<string, unknown> | null;
      if (!parsed || typeof parsed !== 'object') continue;
      if (!defaultRoute) {
        const def = parsed['agent-default-model'] as { provider?: unknown; model?: unknown } | undefined;
        if (typeof def?.provider === 'string' && def.provider && typeof def?.model === 'string' && def.model) {
          defaultRoute = { provider: def.provider, model: def.model };
        }
      }
      const llmPiAi = parsed['llm-pi-ai'] as
        | { providers?: Record<string, { models?: Array<{ id?: string; name?: string; inputModalities?: string[] }> }> }
        | undefined;
      if (llmPiAi?.providers && !providers.length) {
        for (const [provider, cfg] of Object.entries(llmPiAi.providers)) {
          providers.push(provider);
          for (const m of cfg?.models ?? []) {
            if (m?.id) {
              models.push({
                provider,
                id: m.id,
                name: m.name || m.id,
                inputModalities: m.inputModalities,
              });
            }
          }
        }
      }
    } catch {
      // Ignore malformed optional settings
    }
  }

  return { defaultRoute, models, providers };
}

export class ModelResolver {
  private readonly prefs: PrefsStore;

  constructor(
    private readonly ctx: Context,
    private readonly config: ImQQBotConfig,
    private readonly logger: Logger,
    dataDir: string,
  ) {
    this.prefs = new PrefsStore(join(dataDir, 'model-prefs.json'), logger);
  }

  private get sharedKey(): string {
    return sharedPreferencesKey(this.config.appId);
  }

  private readHostDefaultService(targetCtx: Context | undefined): ModelRoute | undefined {
    if (!targetCtx) return undefined;
    try {
      const svc = (targetCtx.get as (name: string) => unknown)('agentDefaultModel') as
        | { currentSelection?(): { provider?: string; model?: string } }
        | undefined;
      const def = svc?.currentSelection?.();
      if (def?.provider && def?.model) {
        return { provider: def.provider, model: def.model };
      }
    } catch {
      // Optional service
    }
    return undefined;
  }

  private getHostDefault(): ModelRoute | undefined {
    const direct = this.readHostDefaultService(this.ctx);
    if (direct) return direct;

    const rootCtx = (this.ctx as unknown as { root?: Context }).root;
    const fromRoot = this.readHostDefaultService(rootCtx);
    if (fromRoot) return fromRoot;

    const profileDir = getProfileDir();
    if (profileDir) {
      const entry = findProfileEntryValue(profileDir, 'agent-default-model');
      if (typeof entry?.provider === 'string' && entry.provider && typeof entry?.model === 'string' && entry.model) {
        return { provider: entry.provider, model: entry.model };
      }
    }

    return undefined;
  }

  getEffectiveRoute(_sessionKey?: string): ModelRoute | undefined {
    const override = this.prefs.getOverride(this.sharedKey);
    if (override) return override;
    if (this.config.provider && this.config.model) {
      return { provider: this.config.provider, model: this.config.model };
    }
    return this.getHostDefault();
  }

  getResumeRoute(_sessionKey?: string): ModelRoute | undefined {
    const override = this.prefs.getOverride(this.sharedKey);
    if (override) return override;
    if (this.config.provider && this.config.model) {
      return { provider: this.config.provider, model: this.config.model };
    }
    return this.getHostDefault();
  }

  async resolveDefaultRoute(): Promise<ModelRoute | undefined> {
    if (this.config.provider?.trim() && this.config.model?.trim()) {
      return { provider: this.config.provider.trim(), model: this.config.model.trim() };
    }
    const hostDefault = this.getHostDefault();
    if (hostDefault) return hostDefault;

    const models = await this.listModels();
    const candidates = models.filter((m) => !/embed|tts|whisper|asr|rerank/i.test(m.id));
    for (const preferred of PREFERRED_PROVIDERS) {
      const hit = candidates.find((m) => m.provider === preferred || m.provider.includes(preferred));
      if (hit) return { provider: hit.provider, model: hit.id };
    }
    const first = candidates[0] ?? models[0];
    if (first) return { provider: first.provider, model: first.id };

    return readSettingsFileModels().defaultRoute;
  }

  async resolveEffectiveRoute(sessionKey?: string, explicit?: { provider?: string; model?: string }): Promise<ModelRoute | undefined> {
    if (explicit?.provider?.trim() && explicit?.model?.trim()) {
      return { provider: explicit.provider.trim(), model: explicit.model.trim() };
    }
    const syncRoute = this.getEffectiveRoute(sessionKey);
    if (syncRoute) return syncRoute;
    return this.resolveDefaultRoute();
  }

  async resolveVisionRoute(explicit?: { provider?: string; model?: string }): Promise<ModelRoute | undefined> {
    if (explicit?.provider?.trim() && explicit?.model?.trim()) {
      return { provider: explicit.provider.trim(), model: explicit.model.trim() };
    }
    const models = await this.listModels();
    const imgModel = models.find((m) => Array.isArray(m.inputModalities) && m.inputModalities.includes('image'));
    if (imgModel) return { provider: imgModel.provider, model: imgModel.id };

    const fallback = await this.resolveDefaultRoute();
    if (fallback && await this.supportsImages(fallback.provider, fallback.model)) {
      return fallback;
    }
    return undefined;
  }

  setOverride(_sessionKey: string, route: ModelRoute): void {
    this.prefs.setOverride(this.sharedKey, route);
  }

  clearOverride(_sessionKey: string): void {
    this.prefs.clearOverride(this.sharedKey);
  }

  getSessionId(sessionKey: string): string | undefined {
    return this.prefs.getSessionId(sessionKey);
  }

  setSessionId(sessionKey: string, sessionId: string): void {
    this.prefs.setSessionId(sessionKey, sessionId);
  }

  clearAllSessionIds(): string[] {
    return this.prefs.clearAllSessionIds();
  }

  getPreset(_sessionKey?: string): string | undefined {
    return this.prefs.getPreset(this.sharedKey);
  }

  setPreset(_sessionKey: string, presetId: string): void {
    this.prefs.setPreset(this.sharedKey, presetId);
  }

  clearPreset(_sessionKey: string): void {
    this.prefs.clearPreset(this.sharedKey);
  }

  listProviders(): string[] {
    try {
      const llm = this.ctx.get('llm') as { listProviders?(): Array<string | { id: string }> } | undefined;
      const fromLlm = (llm?.listProviders?.() ?? []).map((p) => (typeof p === 'string' ? p : p.id));
      if (fromLlm.length > 0) return fromLlm;
    } catch {
      // Fallback below
    }
    return readSettingsFileModels().providers;
  }

  async listModels(): Promise<ModelEntry[]> {
    try {
      const llm = this.ctx.get('llm') as {
        listProviders?(): Array<string | { id: string }>;
        listModels?(provider: string): Promise<readonly { id: string; name?: string; inputModalities?: readonly string[] }[]>;
      } | undefined;
      if (llm?.listProviders && llm.listModels) {
        const entries: ModelEntry[] = [];
        for (const provider of this.listProviders()) {
          try {
            const models = await llm.listModels(provider);
            for (const m of models) {
              entries.push({
                provider,
                id: m.id,
                name: m.name || m.id,
                inputModalities: m.inputModalities,
              });
            }
          } catch (err) {
            this.logger.debug(`listModels(${provider}) failed: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
        if (entries.length > 0) return entries;
      }
    } catch {
      // Fallback below
    }
    return readSettingsFileModels().models;
  }

  async supportsImages(provider?: string, model?: string, signal?: AbortSignal): Promise<boolean> {
    if (!provider || !model) return false;
    try {
      const llm = this.ctx.get('llm') as {
        resolveModelInfo?(provider: string, model: string, signal?: AbortSignal): Promise<{ inputModalities?: readonly string[] }>;
      } | undefined;
      if (!llm?.resolveModelInfo) return false;
      const info = await llm.resolveModelInfo(provider, model, signal);
      return Array.isArray(info.inputModalities) && info.inputModalities.includes('image');
    } catch {
      return false;
    }
  }
}

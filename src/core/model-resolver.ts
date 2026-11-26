import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import yaml from 'js-yaml';
import type { ImQQBotConfig } from '../config.ts';
import { findProfileEntryValue } from '../setup/persist.ts';
import { getProfileDir, resolveDshHome } from '../shared/utils.ts';
import type { Logger } from '../types.ts';

export interface ReasoningEffortOption {
  id: string;
  name: string;
  description?: string;
}

export interface ModelReasoningCapability {
  efforts: readonly ReasoningEffortOption[];
  defaultEffort?: string;
}

export interface ModelRoute {
  provider: string;
  model: string;
  reasoningEffort?: string;
}

export interface ModelEntry {
  provider: string;
  id: string;
  name: string;
  inputModalities?: readonly string[];
  reasoning?: ModelReasoningCapability;
  reasoningKnown?: boolean;
}

interface PrefsData {
  overrides: Record<string, ModelRoute>;
  sessionIds: Record<string, string>;
  presets: Record<string, string>;
}

const PREFERRED_PROVIDERS = ['deepseek-account', 'deepseek-official', 'deepseek'];

function normalizeReasoning(raw: unknown): ModelReasoningCapability | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as { efforts?: unknown; defaultEffort?: unknown };
  if (!Array.isArray(obj.efforts)) return undefined;
  const efforts: ReasoningEffortOption[] = [];
  for (const item of obj.efforts) {
    if (!item || typeof item !== 'object') continue;
    const e = item as { id?: unknown; name?: unknown; description?: unknown };
    if (typeof e.id === 'string' && e.id.trim()) {
      efforts.push({
        id: e.id.trim(),
        name: typeof e.name === 'string' && e.name.trim() ? e.name.trim() : e.id.trim(),
        ...(typeof e.description === 'string' && e.description.trim() ? { description: e.description.trim() } : {}),
      });
    }
  }
  const defaultEffort = typeof obj.defaultEffort === 'string' && obj.defaultEffort.trim()
    ? obj.defaultEffort.trim()
    : undefined;
  if (!efforts.length && !defaultEffort) return undefined;
  return { efforts, ...(defaultEffort ? { defaultEffort } : {}) };
}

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
    const clean: ModelRoute = {
      provider: route.provider,
      model: route.model,
      ...(route.reasoningEffort?.trim() ? { reasoningEffort: route.reasoningEffort.trim() } : {}),
    };
    this.data.overrides[key] = clean;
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
        const def = parsed['agent-default-model'] as { provider?: unknown; model?: unknown; reasoningEffort?: unknown } | undefined;
        if (typeof def?.provider === 'string' && def.provider && typeof def?.model === 'string' && def.model) {
          const effort = typeof def.reasoningEffort === 'string' && def.reasoningEffort.trim()
            ? def.reasoningEffort.trim()
            : undefined;
          defaultRoute = { provider: def.provider, model: def.model, ...(effort ? { reasoningEffort: effort } : {}) };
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

  private get configuredEffort(): string | undefined {
    const raw = this.config.reasoningEffort?.trim();
    return raw || undefined;
  }

  private readHostDefaultService(targetCtx: Context | undefined): ModelRoute | undefined {
    if (!targetCtx) return undefined;
    try {
      const svc = (targetCtx.get as (name: string) => unknown)('agentDefaultModel') as
        | { currentSelection?(): { provider?: string; model?: string; reasoningEffort?: string } }
        | undefined;
      const def = svc?.currentSelection?.();
      if (def?.provider && def?.model) {
        const effort = typeof def.reasoningEffort === 'string' && def.reasoningEffort.trim()
          ? def.reasoningEffort.trim()
          : undefined;
        return { provider: def.provider, model: def.model, ...(effort ? { reasoningEffort: effort } : {}) };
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
        const effort = typeof entry.reasoningEffort === 'string' && entry.reasoningEffort.trim()
          ? entry.reasoningEffort.trim()
          : undefined;
        return { provider: entry.provider, model: entry.model, ...(effort ? { reasoningEffort: effort } : {}) };
      }
    }

    return undefined;
  }

  private applyConfigEffort(route: ModelRoute): ModelRoute {
    const effort = this.configuredEffort ?? route.reasoningEffort;
    return {
      provider: route.provider,
      model: route.model,
      ...(effort ? { reasoningEffort: effort } : {}),
    };
  }

  getEffectiveRoute(_sessionKey?: string): ModelRoute | undefined {
    const override = this.prefs.getOverride(this.sharedKey);
    if (override) {
      const eff = override.reasoningEffort?.trim();
      return {
        provider: override.provider,
        model: override.model,
        ...(eff ? { reasoningEffort: eff } : {}),
      };
    }
    if (this.config.provider?.trim() && this.config.model?.trim()) {
      return this.applyConfigEffort({
        provider: this.config.provider.trim(),
        model: this.config.model.trim(),
      });
    }
    const hostDefault = this.getHostDefault();
    return hostDefault ? this.applyConfigEffort(hostDefault) : undefined;
  }

  getResumeRoute(_sessionKey?: string): ModelRoute | undefined {
    return this.getEffectiveRoute(_sessionKey);
  }

  async resolveModelReasoning(
    provider: string,
    model: string,
    signal?: AbortSignal,
  ): Promise<{ known: boolean; reasoning?: ModelReasoningCapability }> {
    if (!provider || !model) return { known: false };

    try {
      const llm = this.ctx.get('llm') as {
        resolveModelInfo?(provider: string, model: string, signal?: AbortSignal): Promise<{ reasoning?: unknown }>;
      } | undefined;
      if (llm?.resolveModelInfo) {
        const info = await llm.resolveModelInfo(provider, model, signal);
        return { known: true, reasoning: normalizeReasoning(info?.reasoning) };
      }
    } catch {
      // Fallback to modelCatalog below
    }

    try {
      const ctrl = (this.ctx as unknown as {
        sessionController?: {
          modelCatalog?(): Promise<{
            groups?: Array<{
              id: string;
              models?: Array<{ id: string; reasoning?: unknown }>;
            }>;
          }>;
        };
      }).sessionController;
      if (ctrl?.modelCatalog) {
        const catalog = await ctrl.modelCatalog();
        const group = catalog.groups?.find((g) => g.id === provider);
        const found = group?.models?.find((m) => m.id === model);
        if (found) {
          return { known: true, reasoning: normalizeReasoning(found.reasoning) };
        }
      }
    } catch {
      // Ignore optional catalog error
    }

    return { known: false };
  }

  async sanitizeReasoningEffort(
    provider: string,
    model: string,
    effort?: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const trimmed = effort?.trim();
    if (!trimmed) return undefined;

    const { known, reasoning } = await this.resolveModelReasoning(provider, model, signal);
    if (!known) return trimmed;
    if (reasoning?.efforts.some((e) => e.id === trimmed)) {
      return trimmed;
    }

    this.logger.warn(`模型 ${provider}:${model} 不支持思考等级 "${trimmed}"，已回退默认`);
    return undefined;
  }

  async resolveDefaultRoute(): Promise<ModelRoute | undefined> {
    if (this.config.provider?.trim() && this.config.model?.trim()) {
      return this.applyConfigEffort({
        provider: this.config.provider.trim(),
        model: this.config.model.trim(),
      });
    }
    const hostDefault = this.getHostDefault();
    if (hostDefault) return this.applyConfigEffort(hostDefault);

    try {
      const ctrl = (this.ctx as unknown as {
        sessionController?: {
          modelCatalog?(): Promise<{ default?: { provider?: string; model?: string; reasoningEffort?: string } }>;
        };
      }).sessionController;
      const catDefault = (await ctrl?.modelCatalog?.())?.default;
      if (catDefault?.provider && catDefault?.model) {
        return this.applyConfigEffort({
          provider: catDefault.provider,
          model: catDefault.model,
          ...(typeof catDefault.reasoningEffort === 'string' && catDefault.reasoningEffort.trim()
            ? { reasoningEffort: catDefault.reasoningEffort.trim() }
            : {}),
        });
      }
    } catch {
      // Fallback below
    }

    const models = await this.listModels();
    const candidates = models.filter((m) => !/embed|tts|whisper|asr|rerank/i.test(m.id));
    for (const preferred of PREFERRED_PROVIDERS) {
      const hit = candidates.find((m) => m.provider === preferred || m.provider.includes(preferred));
      if (hit) return this.applyConfigEffort({ provider: hit.provider, model: hit.id });
    }
    const first = candidates[0] ?? models[0];
    if (first) return this.applyConfigEffort({ provider: first.provider, model: first.id });

    const fileDefault = readSettingsFileModels().defaultRoute;
    return fileDefault ? this.applyConfigEffort(fileDefault) : undefined;
  }

  async resolveEffectiveRoute(
    sessionKey?: string,
    explicit?: { provider?: string; model?: string; reasoningEffort?: string },
  ): Promise<ModelRoute | undefined> {
    let base: ModelRoute | undefined;
    if (explicit?.provider?.trim() && explicit?.model?.trim()) {
      base = {
        provider: explicit.provider.trim(),
        model: explicit.model.trim(),
        ...(explicit.reasoningEffort?.trim() ? { reasoningEffort: explicit.reasoningEffort.trim() } : {}),
      };
    } else {
      const resolved = this.getEffectiveRoute(sessionKey) ?? await this.resolveDefaultRoute();
      if (!resolved) return undefined;
      const explicitEffort = explicit?.reasoningEffort?.trim();
      base = {
        provider: resolved.provider,
        model: resolved.model,
        ...(explicitEffort ? { reasoningEffort: explicitEffort } : resolved.reasoningEffort ? { reasoningEffort: resolved.reasoningEffort } : {}),
      };
    }

    const validEffort = await this.sanitizeReasoningEffort(base.provider, base.model, base.reasoningEffort);
    return {
      provider: base.provider,
      model: base.model,
      ...(validEffort ? { reasoningEffort: validEffort } : {}),
    };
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
      return { provider: fallback.provider, model: fallback.model };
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
    const modalitiesByKey = new Map<string, readonly string[]>();
    try {
      const llm = this.ctx.get('llm') as {
        listProviders?(): Array<string | { id: string }>;
        listModels?(provider: string): Promise<readonly { id: string; name?: string; inputModalities?: readonly string[] }[]>;
        resolveModelInfo?(provider: string, model: string): Promise<{ inputModalities?: readonly string[]; reasoning?: unknown }>;
      } | undefined;

      // 1. Prefer sessionController.modelCatalog() when available because it already has reasoning metadata
      const ctrl = (this.ctx as unknown as {
        sessionController?: {
          modelCatalog?(): Promise<{
            groups?: Array<{
              id: string;
              models?: Array<{ id: string; name?: string; reasoning?: unknown }>;
            }>;
          }>;
        };
      }).sessionController;

      if (llm?.listProviders && llm.listModels) {
        for (const provider of this.listProviders()) {
          try {
            const rawList = await llm.listModels(provider);
            for (const m of rawList) {
              if (m.inputModalities) {
                modalitiesByKey.set(`${provider}:${m.id}`, m.inputModalities);
              }
            }
          } catch {
            // Ignore per-provider lookup errors
          }
        }
      }

      if (ctrl?.modelCatalog) {
        try {
          const catalog = await ctrl.modelCatalog();
          const catEntries: ModelEntry[] = [];
          for (const g of catalog.groups ?? []) {
            for (const m of g.models ?? []) {
              const reasoning = normalizeReasoning(m.reasoning);
              catEntries.push({
                provider: g.id,
                id: m.id,
                name: m.name || m.id,
                inputModalities: modalitiesByKey.get(`${g.id}:${m.id}`),
                ...(reasoning ? { reasoning } : {}),
                reasoningKnown: true,
              });
            }
          }
          if (catEntries.length > 0) return catEntries;
        } catch {
          // Fallback to llm runtime below
        }
      }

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
        if (entries.length > 0) {
          if (llm.resolveModelInfo) {
            const resolveInfo = llm.resolveModelInfo.bind(llm);
            const CONCURRENCY = 6;
            for (let i = 0; i < entries.length; i += CONCURRENCY) {
              const slice = entries.slice(i, i + CONCURRENCY);
              await Promise.allSettled(
                slice.map(async (entry) => {
                  const info = await resolveInfo(entry.provider, entry.id);
                  entry.reasoningKnown = true;
                  const reasoning = normalizeReasoning(info?.reasoning);
                  if (reasoning) entry.reasoning = reasoning;
                  if (Array.isArray(info?.inputModalities)) entry.inputModalities = info.inputModalities;
                }),
              );
            }
          }
          return entries;
        }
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

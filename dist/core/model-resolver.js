import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import yaml from 'js-yaml';
import { findProfileEntryValue } from "../setup/persist.js";
import { getProfileDir, resolveDshHome } from "../shared/utils.js";
const PREFERRED_PROVIDERS = ['deepseek-account', 'deepseek-official', 'deepseek'];
export class PrefsStore {
    filePath;
    logger;
    data = { overrides: {}, sessionIds: {}, presets: {} };
    constructor(filePath, logger) {
        this.filePath = filePath;
        this.logger = logger;
        this.load();
    }
    load() {
        try {
            if (!existsSync(this.filePath))
                return;
            const parsed = JSON.parse(readFileSync(this.filePath, 'utf8'));
            this.data = {
                overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
                sessionIds: parsed.sessionIds && typeof parsed.sessionIds === 'object' ? parsed.sessionIds : {},
                presets: parsed.presets && typeof parsed.presets === 'object' ? parsed.presets : {},
            };
        }
        catch (err) {
            this.logger?.warn(`model-prefs load failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    save() {
        try {
            mkdirSync(dirname(this.filePath), { recursive: true });
            const tmp = `${this.filePath}.tmp`;
            writeFileSync(tmp, JSON.stringify(this.data, null, 2), { encoding: 'utf8', mode: 0o600 });
            renameSync(tmp, this.filePath);
        }
        catch (err) {
            this.logger?.warn(`model-prefs save failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }
    getOverride(key) {
        return this.data.overrides[key];
    }
    setOverride(key, route) {
        this.data.overrides[key] = route;
        this.save();
    }
    clearOverride(key) {
        delete this.data.overrides[key];
        this.save();
    }
    getSessionId(key) {
        return this.data.sessionIds[key];
    }
    setSessionId(key, sessionId) {
        this.data.sessionIds[key] = sessionId;
        this.save();
    }
    clearAllSessionIds() {
        const ids = Object.values(this.data.sessionIds).filter(Boolean);
        if (ids.length > 0) {
            this.data.sessionIds = {};
            this.save();
        }
        return ids;
    }
    getPreset(key) {
        return this.data.presets[key];
    }
    setPreset(key, presetId) {
        this.data.presets[key] = presetId;
        this.save();
    }
    clearPreset(key) {
        delete this.data.presets[key];
        this.save();
    }
    snapshot() {
        return structuredClone(this.data);
    }
}
export function sharedPreferencesKey(appId) {
    return `qqbot:${appId}:shared`;
}
function readSettingsFileModels() {
    const models = [];
    const providers = [];
    let defaultRoute;
    const home = resolveDshHome();
    for (const fileName of ['settings.yaml', 'settings.yaml.imported']) {
        const fp = join(home, fileName);
        if (!existsSync(fp))
            continue;
        try {
            const parsed = yaml.load(readFileSync(fp, 'utf8'));
            if (!parsed || typeof parsed !== 'object')
                continue;
            if (!defaultRoute) {
                const def = parsed['agent-default-model'];
                if (typeof def?.provider === 'string' && def.provider && typeof def?.model === 'string' && def.model) {
                    defaultRoute = { provider: def.provider, model: def.model };
                }
            }
            const llmPiAi = parsed['llm-pi-ai'];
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
        }
        catch {
            // Ignore malformed optional settings
        }
    }
    return { defaultRoute, models, providers };
}
export class ModelResolver {
    ctx;
    config;
    logger;
    prefs;
    constructor(ctx, config, logger, dataDir) {
        this.ctx = ctx;
        this.config = config;
        this.logger = logger;
        this.prefs = new PrefsStore(join(dataDir, 'model-prefs.json'), logger);
    }
    get sharedKey() {
        return sharedPreferencesKey(this.config.appId);
    }
    readHostDefaultService(targetCtx) {
        if (!targetCtx)
            return undefined;
        try {
            const svc = targetCtx.get('agentDefaultModel');
            const def = svc?.currentSelection?.();
            if (def?.provider && def?.model) {
                return { provider: def.provider, model: def.model };
            }
        }
        catch {
            // Optional service
        }
        return undefined;
    }
    getHostDefault() {
        const direct = this.readHostDefaultService(this.ctx);
        if (direct)
            return direct;
        const rootCtx = this.ctx.root;
        const fromRoot = this.readHostDefaultService(rootCtx);
        if (fromRoot)
            return fromRoot;
        const profileDir = getProfileDir();
        if (profileDir) {
            const entry = findProfileEntryValue(profileDir, 'agent-default-model');
            if (typeof entry?.provider === 'string' && entry.provider && typeof entry?.model === 'string' && entry.model) {
                return { provider: entry.provider, model: entry.model };
            }
        }
        return undefined;
    }
    getEffectiveRoute(_sessionKey) {
        const override = this.prefs.getOverride(this.sharedKey);
        if (override)
            return override;
        if (this.config.provider && this.config.model) {
            return { provider: this.config.provider, model: this.config.model };
        }
        return this.getHostDefault();
    }
    getResumeRoute(_sessionKey) {
        const override = this.prefs.getOverride(this.sharedKey);
        if (override)
            return override;
        if (this.config.provider && this.config.model) {
            return { provider: this.config.provider, model: this.config.model };
        }
        return this.getHostDefault();
    }
    async resolveDefaultRoute() {
        if (this.config.provider?.trim() && this.config.model?.trim()) {
            return { provider: this.config.provider.trim(), model: this.config.model.trim() };
        }
        const hostDefault = this.getHostDefault();
        if (hostDefault)
            return hostDefault;
        const models = await this.listModels();
        const candidates = models.filter((m) => !/embed|tts|whisper|asr|rerank/i.test(m.id));
        for (const preferred of PREFERRED_PROVIDERS) {
            const hit = candidates.find((m) => m.provider === preferred || m.provider.includes(preferred));
            if (hit)
                return { provider: hit.provider, model: hit.id };
        }
        const first = candidates[0] ?? models[0];
        if (first)
            return { provider: first.provider, model: first.id };
        return readSettingsFileModels().defaultRoute;
    }
    async resolveEffectiveRoute(sessionKey, explicit) {
        if (explicit?.provider?.trim() && explicit?.model?.trim()) {
            return { provider: explicit.provider.trim(), model: explicit.model.trim() };
        }
        const syncRoute = this.getEffectiveRoute(sessionKey);
        if (syncRoute)
            return syncRoute;
        return this.resolveDefaultRoute();
    }
    async resolveVisionRoute(explicit) {
        if (explicit?.provider?.trim() && explicit?.model?.trim()) {
            return { provider: explicit.provider.trim(), model: explicit.model.trim() };
        }
        const models = await this.listModels();
        const imgModel = models.find((m) => Array.isArray(m.inputModalities) && m.inputModalities.includes('image'));
        if (imgModel)
            return { provider: imgModel.provider, model: imgModel.id };
        const fallback = await this.resolveDefaultRoute();
        if (fallback && await this.supportsImages(fallback.provider, fallback.model)) {
            return fallback;
        }
        return undefined;
    }
    setOverride(_sessionKey, route) {
        this.prefs.setOverride(this.sharedKey, route);
    }
    clearOverride(_sessionKey) {
        this.prefs.clearOverride(this.sharedKey);
    }
    getSessionId(sessionKey) {
        return this.prefs.getSessionId(sessionKey);
    }
    setSessionId(sessionKey, sessionId) {
        this.prefs.setSessionId(sessionKey, sessionId);
    }
    clearAllSessionIds() {
        return this.prefs.clearAllSessionIds();
    }
    getPreset(_sessionKey) {
        return this.prefs.getPreset(this.sharedKey);
    }
    setPreset(_sessionKey, presetId) {
        this.prefs.setPreset(this.sharedKey, presetId);
    }
    clearPreset(_sessionKey) {
        this.prefs.clearPreset(this.sharedKey);
    }
    listProviders() {
        try {
            const llm = this.ctx.get('llm');
            const fromLlm = (llm?.listProviders?.() ?? []).map((p) => (typeof p === 'string' ? p : p.id));
            if (fromLlm.length > 0)
                return fromLlm;
        }
        catch {
            // Fallback below
        }
        return readSettingsFileModels().providers;
    }
    async listModels() {
        try {
            const llm = this.ctx.get('llm');
            if (llm?.listProviders && llm.listModels) {
                const entries = [];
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
                    }
                    catch (err) {
                        this.logger.debug(`listModels(${provider}) failed: ${err instanceof Error ? err.message : String(err)}`);
                    }
                }
                if (entries.length > 0)
                    return entries;
            }
        }
        catch {
            // Fallback below
        }
        return readSettingsFileModels().models;
    }
    async supportsImages(provider, model, signal) {
        if (!provider || !model)
            return false;
        try {
            const llm = this.ctx.get('llm');
            if (!llm?.resolveModelInfo)
                return false;
            const info = await llm.resolveModelInfo(provider, model, signal);
            return Array.isArray(info.inputModalities) && info.inputModalities.includes('image');
        }
        catch {
            return false;
        }
    }
}
//# sourceMappingURL=model-resolver.js.map
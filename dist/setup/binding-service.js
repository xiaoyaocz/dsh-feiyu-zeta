import { startQrConnect } from '@tencent-connect/qqbot-connector';
import { persistQqCredentials, updatePluginConfig } from "./persist.js";
import { renderQrSvg } from "./qr-svg.js";
export class BindingService {
    ctx;
    config;
    logger;
    hooks;
    state;
    stopQr;
    disposed = false;
    constructor(ctx, config, logger, hooks) {
        this.ctx = ctx;
        this.config = config;
        this.logger = logger;
        this.hooks = hooks;
        this.state = config.appId.trim() && config.appSecret.trim()
            ? { phase: 'bound', appId: config.appId.trim() }
            : { phase: 'starting' };
    }
    getState() {
        if (this.config.appId.trim() && this.config.appSecret.trim() && (this.state.phase === 'starting' || this.state.phase === 'bound')) {
            return {
                phase: 'bound',
                appId: this.config.appId.trim(),
                ...(this.hooks?.getConnectionStatus ? { connection: this.hooks.getConnectionStatus() } : {}),
            };
        }
        return this.state;
    }
    updateConfigRef(nextConfig) {
        this.config = nextConfig;
        if (nextConfig.appId.trim() && nextConfig.appSecret.trim()) {
            this.stopQr?.();
            this.stopQr = undefined;
            this.state = { phase: 'bound', appId: nextConfig.appId.trim() };
        }
        else if (this.state.phase === 'bound') {
            this.state = { phase: 'starting' };
        }
    }
    refreshQr() {
        if (this.disposed)
            return this.state;
        this.stopQr?.();
        this.stopQr = undefined;
        this.state = { phase: 'starting' };
        try {
            this.stopQr = startQrConnect({
                onQrDisplayed: (url) => {
                    void renderQrSvg(url)
                        .then((qrSvg) => {
                        if (!this.disposed && (this.state.phase === 'starting' || this.state.phase === 'waiting')) {
                            this.state = { phase: 'waiting', url, qrSvg, issuedAt: Date.now() };
                        }
                    })
                        .catch(() => {
                        if (!this.disposed && (this.state.phase === 'starting' || this.state.phase === 'waiting')) {
                            this.state = { phase: 'waiting', url, issuedAt: Date.now() };
                        }
                    });
                },
                onQrExpired: () => {
                    if (!this.disposed && this.state.phase === 'waiting') {
                        this.state = { phase: 'starting' };
                    }
                },
                onSuccess: (credentials) => {
                    const first = credentials[0];
                    if (!first?.appId || !first?.appSecret) {
                        this.state = { phase: 'failed', reason: '扫码成功但未返回有效凭据' };
                        return;
                    }
                    this.state = { phase: 'saving' };
                    void this.saveCredentials(first.appId, first.appSecret, first.userOpenid);
                },
                onFailure: (error) => {
                    if (this.state.phase !== 'bound') {
                        this.state = { phase: 'failed', reason: error.message || '扫码绑定失败' };
                    }
                },
            }, { displayQrCodeToConsole: false, source: 'dsh-feiyu-zeta' });
        }
        catch (error) {
            this.state = { phase: 'failed', reason: error instanceof Error ? error.message : String(error) };
        }
        return this.state;
    }
    async manualBind(appId, appSecret) {
        const id = appId.trim();
        const secret = appSecret.trim();
        if (!id || !secret) {
            this.state = { phase: 'failed', reason: '请填写完整的 AppID 和 AppSecret' };
            return this.state;
        }
        this.stopQr?.();
        this.stopQr = undefined;
        this.state = { phase: 'saving' };
        return this.saveCredentials(id, secret);
    }
    async unbind() {
        this.stopQr?.();
        this.stopQr = undefined;
        this.state = { phase: 'saving' };
        this.config.appId = '';
        this.config.appSecret = '';
        await this.hooks?.onCredentialsChanged?.('', '');
        await persistQqCredentials(this.ctx, '', '', { logger: this.logger }).catch((err) => {
            this.logger?.warn(`[setup] 清除凭据持久化失败: ${err instanceof Error ? err.message : String(err)}`);
        });
        this.state = { phase: 'starting' };
        return this.state;
    }
    async applyConfigPatch(rawPatch) {
        const patch = {};
        if (typeof rawPatch.requireMention === 'boolean')
            patch.requireMention = rawPatch.requireMention;
        if (typeof rawPatch.multiBubble === 'boolean')
            patch.multiBubble = rawPatch.multiBubble;
        if (typeof rawPatch.streaming === 'boolean')
            patch.streaming = rawPatch.streaming;
        if (typeof rawPatch.historyLimit === 'number')
            patch.historyLimit = rawPatch.historyLimit;
        if (typeof rawPatch.provider === 'string')
            patch.provider = rawPatch.provider.trim();
        if (typeof rawPatch.model === 'string')
            patch.model = rawPatch.model.trim();
        if (typeof rawPatch.reasoningEffort === 'string')
            patch.reasoningEffort = rawPatch.reasoningEffort.trim();
        if (typeof rawPatch.preset === 'string')
            patch.preset = rawPatch.preset.trim();
        if (typeof rawPatch.groupPrompt === 'string')
            patch.groupPrompt = rawPatch.groupPrompt;
        if (typeof rawPatch.directPrompt === 'string')
            patch.directPrompt = rawPatch.directPrompt;
        if (rawPatch.access && typeof rawPatch.access === 'object') {
            const a = rawPatch.access;
            patch.access = {
                ...this.config.access,
                ...(a.c2cMode === 'open' || a.c2cMode === 'allowlist' || a.c2cMode === 'disabled' ? { c2cMode: a.c2cMode } : {}),
                ...(Array.isArray(a.c2cAllow) ? { c2cAllow: a.c2cAllow.filter((s) => typeof s === 'string') } : {}),
                ...(a.groupMode === 'open' || a.groupMode === 'allowlist' || a.groupMode === 'disabled' ? { groupMode: a.groupMode } : {}),
                ...(Array.isArray(a.groupAllow) ? { groupAllow: a.groupAllow.filter((s) => typeof s === 'string') } : {}),
            };
        }
        if (rawPatch.vision && typeof rawPatch.vision === 'object') {
            const v = rawPatch.vision;
            patch.vision = {
                ...this.config.vision,
                ...(typeof v.enabled === 'boolean' ? { enabled: v.enabled } : {}),
                ...(typeof v.provider === 'string' ? { provider: v.provider.trim() } : {}),
                ...(typeof v.model === 'string' ? { model: v.model.trim() } : {}),
            };
        }
        if (rawPatch.media && typeof rawPatch.media === 'object') {
            const m = rawPatch.media;
            patch.media = {
                ...this.config.media,
                ...(typeof m.enabled === 'boolean' ? { enabled: m.enabled } : {}),
                ...(typeof m.maxMB === 'number' ? { maxMB: m.maxMB } : {}),
                ...(typeof m.ttlHours === 'number' ? { ttlHours: m.ttlHours } : {}),
            };
        }
        Object.assign(this.config, patch);
        await this.hooks?.onConfigChanged?.(patch);
        return updatePluginConfig(this.ctx, patch, { logger: this.logger });
    }
    async saveCredentials(appId, appSecret, userOpenid) {
        try {
            this.config.appId = appId;
            this.config.appSecret = appSecret;
            if (userOpenid) {
                if (this.config.access.c2cMode === 'disabled') {
                    this.config.access.c2cMode = 'open';
                }
                else if (this.config.access.c2cMode === 'allowlist' && !this.config.access.c2cAllow.includes(userOpenid)) {
                    this.config.access.c2cAllow = [...this.config.access.c2cAllow, userOpenid];
                }
            }
            await persistQqCredentials(this.ctx, appId, appSecret, { userOpenid, logger: this.logger });
            await this.hooks?.onCredentialsChanged?.(appId, appSecret);
            this.state = {
                phase: 'bound',
                appId,
                ...(this.hooks?.getConnectionStatus ? { connection: this.hooks.getConnectionStatus() } : {}),
            };
            return this.state;
        }
        catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            this.logger?.error(`[setup] 保存 QQ 凭据失败: ${msg}`);
            this.state = { phase: 'failed', reason: msg };
            return this.state;
        }
    }
    dispose() {
        this.disposed = true;
        this.stopQr?.();
        this.stopQr = undefined;
    }
}
//# sourceMappingURL=binding-service.js.map
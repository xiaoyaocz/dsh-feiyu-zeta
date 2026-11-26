import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { BindStateWire, QQConnectionStatus } from '../shared/bind-protocol.ts';
import type { Logger } from '../types.ts';
export interface BindingServiceHooks {
    onCredentialsChanged?: (appId: string, appSecret: string) => Promise<void> | void;
    onConfigChanged?: (patch: Partial<ImQQBotConfig>) => Promise<void> | void;
    getConnectionStatus?: () => QQConnectionStatus;
}
export declare class BindingService {
    private readonly ctx;
    private config;
    private readonly logger?;
    private readonly hooks?;
    private state;
    private stopQr?;
    private disposed;
    constructor(ctx: Context, config: ImQQBotConfig, logger?: Logger | undefined, hooks?: BindingServiceHooks | undefined);
    getState(): BindStateWire;
    updateConfigRef(nextConfig: ImQQBotConfig): void;
    refreshQr(): BindStateWire;
    manualBind(appId: string, appSecret: string): Promise<BindStateWire>;
    unbind(): Promise<BindStateWire>;
    applyConfigPatch(rawPatch: Record<string, unknown>): Promise<boolean>;
    private saveCredentials;
    dispose(): void;
}
//# sourceMappingURL=binding-service.d.ts.map
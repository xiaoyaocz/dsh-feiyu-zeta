import type { Context } from '@deepseek-ai/cordis';
import { QQBot } from '@tencent-connect/qqbot-nodejs';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import { SessionManager } from '../core/session-manager.ts';
import { SessionRotator } from '../core/session-rotator.ts';
import type { QQConnectionStatus } from '../shared/bind-protocol.ts';
import type { Logger } from '../types.ts';
export interface GatewayHandle {
    readonly bot: QQBot | undefined;
    manager: SessionManager;
    rotator: SessionRotator;
    clearHistory(): void;
    getConnectionStatus(): QQConnectionStatus;
    reconnect(appId?: string, appSecret?: string): Promise<QQConnectionStatus>;
    disconnect(): Promise<void>;
    dispose(): Promise<void>;
}
export declare function bootstrapGateway(options: {
    ctx: Context;
    config: ImQQBotConfig;
    runtime: CompanionRuntime;
    logger: Logger;
}): Promise<GatewayHandle>;
//# sourceMappingURL=gateway.d.ts.map
import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import { type QQConnectionStatus } from '../shared/bind-protocol.ts';
import { type Routes } from '../shared/host-routes.ts';
import type { BindingService } from './binding-service.ts';
export declare function registerBindRoutes(options: {
    ctx: Context;
    server: Routes;
    bindingService: BindingService;
    getConfig: () => ImQQBotConfig;
    onReconnect?: () => Promise<QQConnectionStatus>;
}): () => void;
//# sourceMappingURL=bind-routes.d.ts.map
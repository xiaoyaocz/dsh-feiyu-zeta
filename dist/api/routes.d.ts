import type { Context } from '@deepseek-ai/cordis';
import type { ImQQBotConfig } from '../config.ts';
import type { MemoryDistiller } from '../memory/distiller.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionRotator } from '../core/session-rotator.ts';
import type { BackupCoordinator } from '../modules/backup.ts';
import type { DeploymentManager } from '../modules/deployments.ts';
import type { ImageManager } from '../modules/images.ts';
import type { LifeCoordinator } from '../modules/life.ts';
import type { MemeManager } from '../modules/memes.ts';
import type { PersonaPhotoStore } from '../modules/persona-photo.ts';
import type { QQConnectionStatus } from '../shared/bind-protocol.ts';
import { type Routes } from '../shared/host-routes.ts';
export interface CompanionApiDeps {
    ctx: Context;
    server: Routes;
    runtime: CompanionRuntime;
    distiller: MemoryDistiller;
    rotator?: SessionRotator;
    clearHistory?: () => void;
    memes: MemeManager;
    personaPhoto: PersonaPhotoStore;
    images: ImageManager;
    deployments: DeploymentManager;
    life: LifeCoordinator;
    backup: BackupCoordinator;
    getQqConnection?: () => QQConnectionStatus;
    getQqConfig?: () => ImQQBotConfig;
    onSettingsChanged?: () => Promise<void> | void;
}
export declare function registerCompanionApiRoutes(deps: CompanionApiDeps): () => void;
//# sourceMappingURL=routes.d.ts.map
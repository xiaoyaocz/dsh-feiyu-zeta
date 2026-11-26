import { join, resolve } from 'node:path';
import { ConfigSchema } from "./config.js";
import { CompanionRuntime } from "./core/runtime.js";
import { CompanionState } from "./core/state.js";
import { MemoryDistiller } from "./memory/distiller.js";
import { MemoryEngine } from "./memory/engine.js";
import { registerMemoryTools } from "./memory/tools.js";
import { BackupCoordinator } from "./modules/backup.js";
import { registerBrowserTools } from "./modules/browser.js";
import { DeploymentManager, registerDeploymentTools } from "./modules/deployments.js";
import { ImageManager, registerImageTools } from "./modules/images.js";
import { LifeCoordinator } from "./modules/life.js";
import { MemeManager, registerMemeTools } from "./modules/memes.js";
import { PersonaPhotoStore, registerPersonaPhotoTool } from "./modules/persona-photo.js";
import { registerSettingsTools } from "./modules/settings-tools.js";
import { registerSpeechTools } from "./modules/speech.js";
import { registerCompanionApiRoutes } from "./api/routes.js";
import { registerIdentityTools } from "./persona/tools.js";
import { bootstrapGateway } from "./qq/gateway.js";
import { BindingService, registerBindRoutes } from "./setup/index.js";
import { resolveDshHome, resolveEnv } from "./shared/utils.js";
export const name = 'dsh-feiyu-zeta';
export const Config = ConfigSchema;
export const inject = [
    'storageDomain',
    'credentials',
    'llm',
    'tools',
    'agents',
    'sessions',
    'sessionController',
];
function makeLogger(ctx, debug) {
    const base = ctx.logger ?? console;
    return {
        info: (msg, ...args) => base.info?.(msg, ...args),
        warn: (msg, ...args) => base.warn?.(msg, ...args),
        error: (msg, ...args) => base.error?.(msg, ...args),
        debug: (msg, ...args) => {
            if (debug)
                base.debug?.(msg, ...args);
        },
    };
}
export async function apply(ctx, config) {
    const logger = makeLogger(ctx, config.debug);
    config.appId = resolveEnv(config.appId, 'QQBOT_APPID').trim();
    config.appSecret = resolveEnv(config.appSecret, 'QQBOT_SECRET').trim();
    const dataDir = resolve(config.zeta?.dataDir || join(resolveDshHome(), 'zeta'));
    const state = await CompanionState.open(ctx);
    const memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
    const runtime = new CompanionRuntime(ctx, state, memory, config.appId || '', dataDir);
    runtime.configureQQ(config);
    runtime.configureAccess(config.access);
    runtime.install();
    if (typeof ctx.provide === 'function') {
        ctx.provide('projectZeta', runtime);
    }
    ctx.projectZeta = runtime;
    const memes = new MemeManager(dataDir);
    await memes.init();
    const personaPhoto = await PersonaPhotoStore.open(dataDir);
    const images = new ImageManager(dataDir);
    await images.init();
    const deployments = new DeploymentManager(dataDir);
    await deployments.init();
    const distiller = new MemoryDistiller({
        ctx,
        engine: memory,
        logger,
        getSettings: () => state.settings,
        onMoodChanged: async (mood) => {
            await state.setMoodQuietly({ mood }).catch(() => { });
        },
        fallbackRoute: () => runtime.gateway?.manager.modelResolver.resolveEffectiveRoute('distill'),
        sanitizeReasoningEffort: (provider, model, effort) => runtime.gateway?.manager.modelResolver.sanitizeReasoningEffort(provider, model, effort) ?? Promise.resolve(effort),
    });
    runtime.distiller = distiller;
    // Register pure companion & service tools
    registerIdentityTools(runtime);
    registerMemoryTools(runtime);
    registerSettingsTools(runtime, () => {
        runtime.configureAccess(config.access);
    });
    registerPersonaPhotoTool(runtime, personaPhoto);
    registerMemeTools(runtime, memes);
    registerSpeechTools(runtime);
    registerImageTools(runtime, images, personaPhoto);
    registerBrowserTools(runtime);
    registerDeploymentTools(runtime, deployments);
    // Start QQ Gateway (also initializes SessionManager used by Life & API)
    const gateway = await bootstrapGateway({ ctx, config, runtime, logger });
    // Autonomous Life (uses SessionManager preset/setup composition + pure prompt takeover)
    const life = new LifeCoordinator({
        ctx,
        runtime,
        logger,
        composeSetup: (presetId) => gateway.manager.composeAgentSetup(presetId),
        resolveModel: (explicit) => gateway.manager.modelResolver.resolveEffectiveRoute('life', explicit),
        getCwd: () => config.cwd,
    });
    life.registerTools();
    const backup = new BackupCoordinator(runtime);
    const bindingService = new BindingService(ctx, config, logger, {
        onCredentialsChanged: async (appId, appSecret) => {
            if (appId.trim() && appSecret.trim()) {
                await gateway.reconnect(appId, appSecret);
            }
            else {
                await gateway.disconnect();
            }
        },
        onConfigChanged: () => {
            runtime.configureQQ(config);
            runtime.configureAccess(config.access);
        },
        getConnectionStatus: () => gateway.getConnectionStatus(),
    });
    // Mount owner web routes cleanly inside Cordis webServer + connection scope
    ctx.inject(['webServer', 'connection'], (webCtx) => {
        const server = webCtx.webServer;
        if (!server)
            return;
        webCtx.effect(() => {
            const disposeBindRoutes = registerBindRoutes({
                ctx: webCtx,
                server,
                bindingService,
                getConfig: () => config,
                onReconnect: () => gateway.reconnect(config.appId, config.appSecret),
            });
            const disposeApiRoutes = registerCompanionApiRoutes({
                ctx: webCtx,
                server,
                runtime,
                distiller,
                rotator: gateway.rotator,
                clearHistory: () => gateway.clearHistory(),
                memes,
                personaPhoto,
                images,
                deployments,
                life,
                backup,
                getQqConnection: () => gateway.getConnectionStatus(),
                getQqConfig: () => config,
                onSettingsChanged: () => {
                    if (!state.settings.life.enabled)
                        life.cancel();
                },
            });
            return () => {
                disposeBindRoutes();
                disposeApiRoutes();
            };
        });
    });
    life.start();
    ctx.effect(() => () => {
        void (async () => {
            bindingService.dispose();
            await life.dispose();
            await gateway.dispose();
            distiller.dispose();
            memes.close();
            memory.close();
            await state.close();
        })();
    });
}
export * from "./config.js";
export * from "./core/index.js";
export * from "./memory/index.js";
export * from "./persona/index.js";
export * from "./modules/index.js";
export * from "./qq/index.js";
export * from "./setup/index.js";
export * from "./shared/index.js";
export * from "./types.js";
//# sourceMappingURL=index.js.map
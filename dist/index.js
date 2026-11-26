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
    let state;
    let memory;
    let runtime;
    let memes;
    let distiller;
    let gateway;
    let life;
    let bindingService;
    let shutdownPromise;
    const shutdown = () => {
        if (shutdownPromise)
            return shutdownPromise;
        shutdownPromise = (async () => {
            bindingService?.dispose();
            runtime?.abortActiveRequests();
            await life?.dispose().catch(() => { });
            await gateway?.dispose().catch(() => { });
            await distiller?.dispose().catch(() => { });
            runtime?.dispose();
            try {
                memes?.close();
            }
            catch { /* ignore */ }
            try {
                memory?.close();
            }
            catch { /* ignore */ }
            await state?.close().catch(() => { });
        })();
        return shutdownPromise;
    };
    try {
        state = await CompanionState.open(ctx);
        ctx.effect(() => () => shutdown());
        memory = new MemoryEngine(join(dataDir, 'memory', 'companion.db'));
        runtime = new CompanionRuntime(ctx, state, memory, config.appId || '', dataDir);
        runtime.configureQQ(config);
        runtime.configureAccess(config.access);
        runtime.install();
        if (typeof ctx.provide === 'function') {
            ctx.provide('projectZeta', runtime);
        }
        ctx.projectZeta = runtime;
        memes = new MemeManager(dataDir);
        await memes.init();
        const personaPhoto = await PersonaPhotoStore.open(dataDir);
        const images = new ImageManager(dataDir);
        await images.init();
        const deployments = new DeploymentManager(dataDir);
        await deployments.init();
        const activeState = state;
        const activeRuntime = runtime;
        const activeMemes = memes;
        distiller = new MemoryDistiller({
            ctx,
            engine: memory,
            logger,
            getSettings: () => activeState.settings,
            onMoodChanged: async (mood) => {
                await activeState.setMoodQuietly({ mood }).catch(() => { });
            },
            fallbackRoute: () => activeRuntime.gateway?.manager.modelResolver.resolveEffectiveRoute('distill'),
            sanitizeReasoningEffort: (provider, model, effort) => activeRuntime.gateway?.manager.modelResolver.sanitizeReasoningEffort(provider, model, effort) ?? Promise.resolve(effort),
        });
        runtime.distiller = distiller;
        // Register pure companion & service tools
        registerIdentityTools(runtime);
        registerMemoryTools(runtime);
        registerSettingsTools(runtime, () => {
            activeRuntime.configureAccess(config.access);
        });
        registerPersonaPhotoTool(runtime, personaPhoto);
        registerMemeTools(runtime, memes);
        registerSpeechTools(runtime);
        registerImageTools(runtime, images, personaPhoto);
        registerBrowserTools(runtime);
        registerDeploymentTools(runtime, deployments);
        // Start QQ Gateway (also initializes SessionManager used by Life & API)
        gateway = await bootstrapGateway({ ctx, config, runtime, logger });
        const activeGateway = gateway;
        // Autonomous Life (uses SessionManager preset/setup composition + pure prompt takeover)
        life = new LifeCoordinator({
            ctx,
            runtime,
            logger,
            composeSetup: (presetId) => activeGateway.manager.composeAgentSetup(presetId),
            resolveModel: (explicit) => activeGateway.manager.modelResolver.resolveEffectiveRoute('life', explicit),
            getCwd: () => config.cwd,
        });
        life.registerTools();
        const activeLife = life;
        const activeDistiller = distiller;
        const backup = new BackupCoordinator(runtime);
        bindingService = new BindingService(ctx, config, logger, {
            onCredentialsChanged: async (appId, appSecret) => {
                if (appId.trim() && appSecret.trim()) {
                    await activeGateway.reconnect(appId, appSecret);
                }
                else {
                    await activeGateway.disconnect();
                }
            },
            onConfigChanged: () => {
                activeRuntime.configureQQ(config);
                activeRuntime.configureAccess(config.access);
            },
            getConnectionStatus: () => activeGateway.getConnectionStatus(),
        });
        const activeBindingService = bindingService;
        // Mount owner web routes cleanly inside Cordis webServer + connection scope
        ctx.inject(['webServer', 'connection'], (webCtx) => {
            const server = webCtx.webServer;
            if (!server)
                return;
            webCtx.effect(() => {
                const disposeBindRoutes = registerBindRoutes({
                    ctx: webCtx,
                    server,
                    bindingService: activeBindingService,
                    getConfig: () => config,
                    onReconnect: () => activeGateway.reconnect(config.appId, config.appSecret),
                });
                const disposeApiRoutes = registerCompanionApiRoutes({
                    ctx: webCtx,
                    server,
                    runtime: activeRuntime,
                    distiller: activeDistiller,
                    rotator: activeGateway.rotator,
                    clearHistory: () => activeGateway.clearHistory(),
                    memes: activeMemes,
                    personaPhoto,
                    images,
                    deployments,
                    life: activeLife,
                    backup,
                    getQqConnection: () => activeGateway.getConnectionStatus(),
                    getQqConfig: () => config,
                    onSettingsChanged: () => {
                        if (!activeState.settings.life.enabled)
                            activeLife.cancel();
                    },
                });
                return () => {
                    disposeBindRoutes();
                    disposeApiRoutes();
                };
            });
        });
        runtime.recomposeLiveAgents();
        life.start();
    }
    catch (error) {
        await shutdown();
        throw error;
    }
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
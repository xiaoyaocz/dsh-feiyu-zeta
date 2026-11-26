import { join, resolve } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { ConfigSchema, type ImQQBotConfig } from './config.ts';
import { CompanionRuntime } from './core/runtime.ts';
import { CompanionState } from './core/state.ts';
import { MemoryDistiller } from './memory/distiller.ts';
import { MemoryEngine } from './memory/engine.ts';
import { registerMemoryTools } from './memory/tools.ts';
import { BackupCoordinator } from './modules/backup.ts';
import { registerBrowserTools } from './modules/browser.ts';
import { DeploymentManager, registerDeploymentTools } from './modules/deployments.ts';
import { ImageManager, registerImageTools } from './modules/images.ts';
import { LifeCoordinator } from './modules/life.ts';
import { MemeManager, registerMemeTools } from './modules/memes.ts';
import { PersonaPhotoStore, registerPersonaPhotoTool } from './modules/persona-photo.ts';
import { registerSettingsTools } from './modules/settings-tools.ts';
import { registerSpeechTools } from './modules/speech.ts';
import { registerCompanionApiRoutes } from './api/routes.ts';
import { registerIdentityTools } from './persona/tools.ts';
import { bootstrapGateway } from './qq/gateway.ts';
import { BindingService, registerBindRoutes } from './setup/index.ts';
import type { Routes } from './shared/host-routes.ts';
import { resolveDshHome, resolveEnv } from './shared/utils.ts';
import type { Logger } from './types.ts';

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

function makeLogger(ctx: Context, debug: boolean): Logger {
  const base = ctx.logger ?? console;
  return {
    info: (msg, ...args) => base.info?.(msg, ...args),
    warn: (msg, ...args) => base.warn?.(msg, ...args),
    error: (msg, ...args) => base.error?.(msg, ...args),
    debug: (msg, ...args) => {
      if (debug) base.debug?.(msg, ...args);
    },
  };
}

export async function apply(ctx: Context, config: ImQQBotConfig): Promise<void> {
  const logger = makeLogger(ctx, config.debug);
  config.appId = resolveEnv(config.appId, 'QQBOT_APPID').trim();
  config.appSecret = resolveEnv(config.appSecret, 'QQBOT_SECRET').trim();

  const dataDir = resolve(config.zeta?.dataDir || join(resolveDshHome(), 'zeta'));
  let state: CompanionState | undefined;
  let memory: MemoryEngine | undefined;
  let runtime: CompanionRuntime | undefined;
  let memes: MemeManager | undefined;
  let distiller: MemoryDistiller | undefined;
  let gateway: Awaited<ReturnType<typeof bootstrapGateway>> | undefined;
  let life: LifeCoordinator | undefined;
  let bindingService: BindingService | undefined;
  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (): Promise<void> => {
    if (shutdownPromise) return shutdownPromise;
    shutdownPromise = (async () => {
      bindingService?.dispose();
      runtime?.abortActiveRequests();
      await life?.dispose().catch(() => {});
      await gateway?.dispose().catch(() => {});
      await distiller?.dispose().catch(() => {});
      runtime?.dispose();
      try { memes?.close(); } catch { /* ignore */ }
      try { memory?.close(); } catch { /* ignore */ }
      await state?.close().catch(() => {});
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

    if (typeof (ctx as unknown as { provide?: (k: string, v: unknown) => void }).provide === 'function') {
      (ctx as unknown as { provide(k: string, v: unknown): void }).provide('projectZeta', runtime);
    }
    (ctx as unknown as { projectZeta: CompanionRuntime }).projectZeta = runtime;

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
        await activeState.setMoodQuietly({ mood }).catch(() => {});
      },
      fallbackRoute: () => activeRuntime.gateway?.manager.modelResolver.resolveEffectiveRoute('distill'),
      sanitizeReasoningEffort: (provider, model, effort) =>
        activeRuntime.gateway?.manager.modelResolver.sanitizeReasoningEffort(provider, model, effort) ?? Promise.resolve(effort),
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
        } else {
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
    (ctx as unknown as {
      inject(deps: string[], fn: (webCtx: Context) => void): () => void;
    }).inject(['webServer', 'connection'], (webCtx) => {
      const server = (webCtx as unknown as { webServer?: Routes }).webServer;
      if (!server) return;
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
            if (!activeState.settings.life.enabled) activeLife.cancel();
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
  } catch (error) {
    await shutdown();
    throw error;
  }
}

export * from './config.ts';
export * from './core/index.ts';
export * from './memory/index.ts';
export * from './persona/index.ts';
export * from './modules/index.ts';
export * from './qq/index.ts';
export * from './setup/index.ts';
export * from './shared/index.ts';
export * from './types.ts';

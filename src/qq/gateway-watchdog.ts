import type { QQConnectionStatus } from '../shared/bind-protocol.ts';
import type { Logger } from '../types.ts';

export interface GatewayWsLike {
  readyState: number;
  on?(event: string, listener: (...args: any[]) => void): unknown;
  ping?(data?: unknown): unknown;
  terminate?(): unknown;
}

export interface GatewayBotLike {
  gateway?: {
    currentWs?: GatewayWsLike | null;
  } | null;
}

export interface GatewayWatchdogState {
  status: QQConnectionStatus['status'];
  bot?: GatewayBotLike;
  disposed: boolean;
  hasCredentials: boolean;
}

export interface GatewayWatchdogOptions {
  getState: () => GatewayWatchdogState;
  onTriggerReconnect: (reason: string) => void;
  logger?: Logger;
  now?: () => number;
  checkIntervalMs?: number;
  defaultHeartbeatIntervalMs?: number;
  pingAfterSilentFactor?: number;
  minPingAfterSilentMs?: number;
  zombieAfterSilentFactor?: number;
  minZombieAfterSilentMs?: number;
  handshakeStallMs?: number;
  connectingStallMs?: number;
  backoffDelaysMs?: readonly number[];
}

const DEFAULT_BACKOFF_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000, 60_000] as const;

function decodeFrameText(raw: unknown): string | undefined {
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (raw instanceof ArrayBuffer) return Buffer.from(raw).toString('utf8');
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('utf8');
  return undefined;
}

/**
 * Monitors underlying QQ WebSocket liveness & handshake progress to recover from
 * silent/half-open network drops and startup/reconnect stalls without requiring restart.
 */
export class GatewayWatchdog {
  private readonly getState: () => GatewayWatchdogState;
  private readonly onTriggerReconnect: (reason: string) => void;
  private readonly logger?: Logger;
  private readonly now: () => number;
  private readonly checkIntervalMs: number;
  private readonly defaultHeartbeatIntervalMs: number;
  private readonly pingAfterSilentFactor: number;
  private readonly minPingAfterSilentMs: number;
  private readonly zombieAfterSilentFactor: number;
  private readonly minZombieAfterSilentMs: number;
  private readonly handshakeStallMs: number;
  private readonly connectingStallMs: number;
  private readonly backoffDelaysMs: readonly number[];

  private heartbeatIntervalMs: number;
  private lastInboundFrameAt: number;
  private lastProgressAt: number;
  private wsOpenedAt = 0;
  private lastPingSentAt = 0;
  private supervisorAttempt = 0;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private checkTimer?: ReturnType<typeof setInterval>;
  private readonly observedSockets = new WeakSet<object>();

  constructor(options: GatewayWatchdogOptions) {
    this.getState = options.getState;
    this.onTriggerReconnect = options.onTriggerReconnect;
    this.logger = options.logger;
    this.now = options.now ?? (() => Date.now());
    this.checkIntervalMs = Math.max(1000, options.checkIntervalMs ?? 15_000);
    this.defaultHeartbeatIntervalMs = Math.max(5000, options.defaultHeartbeatIntervalMs ?? 45_000);
    this.pingAfterSilentFactor = options.pingAfterSilentFactor ?? 1.3;
    this.minPingAfterSilentMs = Math.max(5000, options.minPingAfterSilentMs ?? 60_000);
    this.zombieAfterSilentFactor = options.zombieAfterSilentFactor ?? 2.4;
    this.minZombieAfterSilentMs = Math.max(10_000, options.minZombieAfterSilentMs ?? 110_000);
    this.handshakeStallMs = Math.max(5000, options.handshakeStallMs ?? 45_000);
    this.connectingStallMs = Math.max(10_000, options.connectingStallMs ?? 120_000);
    this.backoffDelaysMs = options.backoffDelaysMs?.length ? options.backoffDelaysMs : DEFAULT_BACKOFF_DELAYS_MS;

    const t = this.now();
    this.heartbeatIntervalMs = this.defaultHeartbeatIntervalMs;
    this.lastInboundFrameAt = t;
    this.lastProgressAt = t;
  }

  start(): void {
    if (this.checkTimer) return;
    this.checkTimer = setInterval(() => {
      this.tick();
    }, this.checkIntervalMs);
    this.checkTimer.unref?.();
  }

  stop(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = undefined;
    }
    this.cancelReconnect();
  }

  cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
  }

  hasPendingReconnect(): boolean {
    return this.reconnectTimer !== undefined;
  }

  resetBackoff(): void {
    this.supervisorAttempt = 0;
  }

  onConnectionStarting(): void {
    this.cancelReconnect();
    const t = this.now();
    this.heartbeatIntervalMs = this.defaultHeartbeatIntervalMs;
    this.lastInboundFrameAt = t;
    this.lastProgressAt = t;
    this.wsOpenedAt = 0;
    this.lastPingSentAt = 0;
  }

  onConnected(): void {
    this.cancelReconnect();
    this.supervisorAttempt = 0;
    const t = this.now();
    this.lastInboundFrameAt = t;
    this.lastProgressAt = t;
    this.wsOpenedAt = 0;
    this.lastPingSentAt = 0;
  }

  onActivity(): void {
    const t = this.now();
    this.lastInboundFrameAt = t;
    this.lastProgressAt = t;
  }

  onProgress(): void {
    this.lastProgressAt = this.now();
  }

  scheduleReconnect(reason: string, options?: { minDelayMs?: number }): number | undefined {
    const state = this.getState();
    if (state.disposed || !state.hasCredentials || state.status === 'unbound') return undefined;
    if (this.reconnectTimer) return undefined;

    const baseDelay =
      this.backoffDelaysMs[Math.min(this.supervisorAttempt, this.backoffDelaysMs.length - 1)] ?? 60_000;
    const delay = Math.max(options?.minDelayMs ?? 0, baseDelay);
    this.supervisorAttempt += 1;
    this.logger?.warn(`[qq/gateway] ${reason}，将于 ${Math.round(delay / 1000)}s 后自动重连 (第 ${this.supervisorAttempt} 次)`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      const latest = this.getState();
      if (latest.disposed || !latest.hasCredentials || latest.status === 'unbound') return;
      this.onTriggerReconnect(reason);
    }, delay);
    this.reconnectTimer.unref?.();
    return delay;
  }

  attachCurrentSocket(ws: GatewayWsLike | null | undefined): void {
    if (!ws || typeof ws !== 'object') return;
    if (ws.readyState === 1 && this.wsOpenedAt === 0) {
      this.wsOpenedAt = this.now();
    }
    if (this.observedSockets.has(ws)) return;
    this.observedSockets.add(ws);
    if (typeof ws.on !== 'function') return;

    ws.on('open', () => {
      const t = this.now();
      this.wsOpenedAt = t;
      this.lastProgressAt = t;
    });

    ws.on('message', (data: unknown) => {
      const t = this.now();
      this.lastInboundFrameAt = t;
      this.lastProgressAt = t;
      this.lastPingSentAt = 0;
      const text = decodeFrameText(data);
      if (!text || !text.includes('heartbeat_interval')) return;
      try {
        const parsed = JSON.parse(text) as { op?: unknown; d?: { heartbeat_interval?: unknown } };
        const hb = Number(parsed?.d?.heartbeat_interval);
        if (parsed?.op === 10 && Number.isFinite(hb) && hb > 0) {
          this.heartbeatIntervalMs = Math.min(300_000, Math.max(5_000, hb));
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    ws.on('pong', () => {
      const t = this.now();
      this.lastInboundFrameAt = t;
      this.lastProgressAt = t;
      this.lastPingSentAt = 0;
    });

    ws.on('close', () => {
      this.lastProgressAt = this.now();
      this.wsOpenedAt = 0;
    });
  }

  tick(): void {
    const state = this.getState();
    if (state.disposed || !state.hasCredentials || state.status === 'unbound') return;

    const ws = state.bot?.gateway?.currentWs ?? null;
    this.attachCurrentSocket(ws);

    if (this.reconnectTimer) return;
    const t = this.now();

    if (state.status === 'connected') {
      if (!ws || ws.readyState === 2 || ws.readyState === 3) {
        if (t - this.lastProgressAt >= 20_000) {
          this.onTriggerReconnect('底层 WebSocket 已关闭但连接状态未恢复');
        }
        return;
      }

      const silentMs = t - this.lastInboundFrameAt;
      const zombieThreshold = Math.max(
        Math.round(this.heartbeatIntervalMs * this.zombieAfterSilentFactor),
        this.minZombieAfterSilentMs,
      );
      const pingThreshold = Math.max(
        Math.round(this.heartbeatIntervalMs * this.pingAfterSilentFactor),
        this.minPingAfterSilentMs,
      );

      if (silentMs >= zombieThreshold) {
        this.logger?.warn(`[qq/gateway] 检测到僵尸连接（已 ${Math.round(silentMs / 1000)}s 未收到网关心跳或帧），强制重建连接`);
        try {
          ws.terminate?.();
        } catch {
          // Ignore terminate failure
        }
        this.onTriggerReconnect(`检测到僵尸连接（已 ${Math.round(silentMs / 1000)}s 未收到心跳响应）`);
        return;
      }

      const pingCooldown = Math.max(15_000, Math.round(this.heartbeatIntervalMs / 2));
      if (silentMs >= pingThreshold && t - this.lastPingSentAt >= pingCooldown) {
        this.lastPingSentAt = t;
        try {
          ws.ping?.();
        } catch {
          // Ignore ping failure
        }
      }
      return;
    }

    if (state.status === 'connecting') {
      if (ws && ws.readyState === 1 && this.wsOpenedAt > 0 && t - this.wsOpenedAt >= this.handshakeStallMs) {
        const stalledSec = Math.round((t - this.wsOpenedAt) / 1000);
        this.logger?.warn(`[qq/gateway] 网关握手超时（连接打开 ${stalledSec}s 未就绪），重建连接`);
        try {
          ws.terminate?.();
        } catch {
          // Ignore terminate failure
        }
        this.onTriggerReconnect(`握手超时（连接打开 ${stalledSec}s 未就绪）`);
        return;
      }

      if (t - this.lastProgressAt >= this.connectingStallMs) {
        const stalledSec = Math.round((t - this.lastProgressAt) / 1000);
        this.onTriggerReconnect(`重连停滞超过 ${stalledSec}s`);
      }
      return;
    }

    if (state.status === 'error' || state.status === 'disconnected') {
      this.scheduleReconnect('检测到 QQ 网关处于断开或异常状态');
    }
  }
}

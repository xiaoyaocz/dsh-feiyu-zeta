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
/**
 * Monitors underlying QQ WebSocket liveness & handshake progress to recover from
 * silent/half-open network drops and startup/reconnect stalls without requiring restart.
 */
export declare class GatewayWatchdog {
    private readonly getState;
    private readonly onTriggerReconnect;
    private readonly logger?;
    private readonly now;
    private readonly checkIntervalMs;
    private readonly defaultHeartbeatIntervalMs;
    private readonly pingAfterSilentFactor;
    private readonly minPingAfterSilentMs;
    private readonly zombieAfterSilentFactor;
    private readonly minZombieAfterSilentMs;
    private readonly handshakeStallMs;
    private readonly connectingStallMs;
    private readonly backoffDelaysMs;
    private heartbeatIntervalMs;
    private lastInboundFrameAt;
    private lastProgressAt;
    private wsOpenedAt;
    private lastPingSentAt;
    private supervisorAttempt;
    private reconnectTimer?;
    private checkTimer?;
    private readonly observedSockets;
    constructor(options: GatewayWatchdogOptions);
    start(): void;
    stop(): void;
    cancelReconnect(): void;
    hasPendingReconnect(): boolean;
    resetBackoff(): void;
    onConnectionStarting(): void;
    onConnected(): void;
    onActivity(): void;
    onProgress(): void;
    scheduleReconnect(reason: string, options?: {
        minDelayMs?: number;
    }): number | undefined;
    attachCurrentSocket(ws: GatewayWsLike | null | undefined): void;
    tick(): void;
}
//# sourceMappingURL=gateway-watchdog.d.ts.map
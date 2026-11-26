export declare const BIND_STATE_PATH = "/plugins/dsh-feiyu-zeta/qqbot/bind";
export declare const BIND_REFRESH_PATH = "/plugins/dsh-feiyu-zeta/qqbot/bind/refresh";
export declare const BIND_MANUAL_PATH = "/plugins/dsh-feiyu-zeta/qqbot/bind/manual";
export declare const BIND_UNBIND_PATH = "/plugins/dsh-feiyu-zeta/qqbot/bind/unbind";
export declare const BIND_RECONNECT_PATH = "/plugins/dsh-feiyu-zeta/qqbot/bind/reconnect";
export declare const BIND_CONFIG_PATH = "/plugins/dsh-feiyu-zeta/qqbot/config";
export interface QQConnectionStatus {
    status: 'unbound' | 'connecting' | 'connected' | 'disconnected' | 'error';
    appId?: string;
    connectedAt?: number;
    lastError?: string;
    lastCloseCode?: number;
    inboundCount: number;
}
export type BindStateWire = {
    phase: 'starting';
} | {
    phase: 'waiting';
    url: string;
    qrSvg?: string;
    issuedAt: number;
} | {
    phase: 'saving';
} | {
    phase: 'failed';
    reason: string;
} | {
    phase: 'bound';
    appId: string;
    connection?: QQConnectionStatus;
};
//# sourceMappingURL=bind-protocol.d.ts.map
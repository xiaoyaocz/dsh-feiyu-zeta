import { QQBOT_API_PATH } from './http-paths.ts';

export const BIND_STATE_PATH = `${QQBOT_API_PATH}/bind`;
export const BIND_REFRESH_PATH = `${QQBOT_API_PATH}/bind/refresh`;
export const BIND_MANUAL_PATH = `${QQBOT_API_PATH}/bind/manual`;
export const BIND_UNBIND_PATH = `${QQBOT_API_PATH}/bind/unbind`;
export const BIND_RECONNECT_PATH = `${QQBOT_API_PATH}/bind/reconnect`;
export const BIND_CONFIG_PATH = `${QQBOT_API_PATH}/config`;

export interface QQConnectionStatus {
  status: 'unbound' | 'connecting' | 'connected' | 'disconnected' | 'error';
  appId?: string;
  connectedAt?: number;
  lastError?: string;
  lastCloseCode?: number;
  inboundCount: number;
}

export type BindStateWire =
  | { phase: 'starting' }
  | { phase: 'waiting'; url: string; qrSvg?: string; issuedAt: number }
  | { phase: 'saving' }
  | { phase: 'failed'; reason: string }
  | { phase: 'bound'; appId: string; connection?: QQConnectionStatus };

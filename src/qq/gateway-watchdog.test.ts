import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayWatchdog } from './gateway-watchdog.ts';

class FakeSocket extends EventEmitter {
  readyState: number;
  pingCount = 0;
  terminatedCount = 0;

  constructor(readyState = 1) {
    super();
    this.readyState = readyState;
  }

  ping() {
    this.pingCount += 1;
  }

  terminate() {
    this.terminatedCount += 1;
    this.readyState = 3;
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('qq/gateway-watchdog', () => {
  it('stays quiet when HELLO interval and HEARTBEAT_ACK frames arrive normally', () => {
    let nowMs = 1_000_000;
    const ws = new FakeSocket(1);
    const triggers: string[] = [];

    const wd = new GatewayWatchdog({
      now: () => nowMs,
      getState: () => ({
        status: 'connected',
        bot: { gateway: { currentWs: ws } },
        disposed: false,
        hasCredentials: true,
      }),
      onTriggerReconnect: (r) => triggers.push(r),
    });

    wd.onConnectionStarting();
    wd.tick();

    // Receive HELLO with 41.25s heartbeat interval + CONNECTED
    ws.emit('message', Buffer.from(JSON.stringify({ op: 10, d: { heartbeat_interval: 41_250 } })));
    wd.onConnected();

    // Advance 42s -> HEARTBEAT_ACK arrives -> advance another 42s
    nowMs += 42_000;
    wd.tick();
    ws.emit('message', Buffer.from(JSON.stringify({ op: 11 })));
    nowMs += 42_000;
    wd.tick();

    expect(ws.pingCount).toBe(0);
    expect(ws.terminatedCount).toBe(0);
    expect(triggers).toHaveLength(0);
  });

  it('sends WebSocket ping during silence, recovers on pong, and terminates zombie sockets when silence persists', () => {
    let nowMs = 2_000_000;
    const ws = new FakeSocket(1);
    const triggers: string[] = [];

    const wd = new GatewayWatchdog({
      now: () => nowMs,
      getState: () => ({
        status: 'connected',
        bot: { gateway: { currentWs: ws } },
        disposed: false,
        hasCredentials: true,
      }),
      onTriggerReconnect: (r) => triggers.push(r),
    });

    wd.onConnectionStarting();
    wd.tick();
    ws.emit('message', Buffer.from(JSON.stringify({ op: 10, d: { heartbeat_interval: 45_000 } })));
    wd.onConnected();

    // 61s silent (>= 60s minPingAfterSilentMs) -> ping sent
    nowMs += 61_000;
    wd.tick();
    expect(ws.pingCount).toBe(1);
    expect(triggers).toHaveLength(0);

    // Server responds with pong -> liveness resets, no reconnect triggered
    ws.emit('pong');
    nowMs += 50_000;
    wd.tick();
    expect(ws.terminatedCount).toBe(0);
    expect(triggers).toHaveLength(0);

    // Now simulate complete silent drop for 115s -> terminate & trigger reconnect
    nowMs += 65_000; // total 115s since pong
    wd.tick();
    expect(ws.terminatedCount).toBe(1);
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toContain('僵尸连接');
  });

  it('terminates hung post-open handshake and recovers stalled connecting state', () => {
    let nowMs = 3_000_000;
    const ws = new FakeSocket(0);
    const triggers: string[] = [];
    let status: 'connecting' | 'error' = 'connecting';

    const wd = new GatewayWatchdog({
      now: () => nowMs,
      getState: () => ({
        status,
        bot: { gateway: { currentWs: ws } },
        disposed: false,
        hasCredentials: true,
      }),
      onTriggerReconnect: (r) => triggers.push(r),
    });

    wd.onConnectionStarting();
    wd.tick();
    ws.readyState = 1;
    ws.emit('open');

    nowMs += 46_000; // > handshakeStallMs (45s) without READY/RESUMED
    wd.tick();
    expect(ws.terminatedCount).toBe(1);
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toContain('握手超时');

    // Connecting stall without socket open
    const wsDead = new FakeSocket(0);
    const triggers2: string[] = [];
    let now2 = 4_000_000;
    const wd2 = new GatewayWatchdog({
      now: () => now2,
      getState: () => ({
        status: 'connecting',
        bot: { gateway: { currentWs: wsDead } },
        disposed: false,
        hasCredentials: true,
      }),
      onTriggerReconnect: (r) => triggers2.push(r),
    });
    wd2.onConnectionStarting();
    now2 += 121_000;
    wd2.tick();
    expect(triggers2).toHaveLength(1);
    expect(triggers2[0]).toContain('重连停滞');
  });

  it('applies bounded exponential backoff, deduplicates pending timers, and resets on connect', () => {
    vi.useFakeTimers();
    const triggers: string[] = [];
    let status: 'error' | 'connecting' | 'connected' = 'error';

    const wd = new GatewayWatchdog({
      getState: () => ({
        status,
        disposed: false,
        hasCredentials: true,
      }),
      onTriggerReconnect: (r) => triggers.push(r),
    });

    expect(wd.scheduleReconnect('fail-1')).toBe(2000);
    // Duplicate schedule while timer is pending is ignored
    expect(wd.scheduleReconnect('fail-dup')).toBeUndefined();
    expect(wd.hasPendingReconnect()).toBe(true);

    vi.advanceTimersByTime(2000);
    expect(triggers).toEqual(['fail-1']);

    // Second failure uses 5000ms
    expect(wd.scheduleReconnect('fail-2')).toBe(5000);
    vi.advanceTimersByTime(5000);
    expect(triggers).toEqual(['fail-1', 'fail-2']);

    // Auth failure honors minDelayMs floor
    expect(wd.scheduleReconnect('auth-401', { minDelayMs: 60_000 })).toBe(60_000);
    wd.cancelReconnect();

    // After onConnected(), backoff resets back to 2000ms
    status = 'connected';
    wd.onConnected();
    status = 'error';
    expect(wd.scheduleReconnect('later-drop')).toBe(2000);
    wd.stop();
  });
});

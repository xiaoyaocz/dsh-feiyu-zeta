import { afterEach, describe, expect, it, vi } from 'vitest';
import { InboundBatcher, type BatchTimingConfig, type InboundBatch, type QueuedInboundMessage } from './batcher.ts';
import { canAbsorbPendingFollowup } from './inbound.ts';

function makeMessage(overrides: Partial<QueuedInboundMessage> & { msgId: string; text?: string }): QueuedInboundMessage {
  const scope = overrides.scope ?? 'group';
  const peerId = overrides.peerId ?? 'g1';
  return {
    scope,
    peerId,
    senderId: overrides.senderId ?? 'u1',
    senderName: overrides.senderName ?? '群友A',
    msgId: overrides.msgId,
    eventId: overrides.eventId,
    text: overrides.text ?? overrides.msgId,
    mentionedBot: overrides.mentionedBot ?? false,
    attachments: overrides.attachments ?? [],
    quotedText: overrides.quotedText,
    quotedAttachments: overrides.quotedAttachments,
    rawPayload: overrides.rawPayload,
    replyTarget: overrides.replyTarget ?? { scope, targetId: peerId, msgId: overrides.msgId },
    receivedAt: overrides.receivedAt ?? Date.now(),
  };
}

describe('qq/batcher', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid group messages within sliding groupWaitMs into one batch', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    const batches: InboundBatch[] = [];
    const batcher = new InboundBatcher({
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    batcher.enqueue(makeMessage({ msgId: 'm1', text: '第一句' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(batches).toHaveLength(0);

    batcher.enqueue(makeMessage({ msgId: 'm2', text: '第二句' }));
    await vi.advanceTimersByTimeAsync(1500);
    expect(batches).toHaveLength(0);

    batcher.enqueue(makeMessage({ msgId: 'm3', text: '第三句' }));
    await vi.advanceTimersByTimeAsync(2499);
    expect(batches).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(batches).toHaveLength(1);
    expect(batches[0]!.items.map((i) => i.msgId)).toEqual(['m1', 'm2', 'm3']);

    batcher.dispose();
  });

  it('flushes continuous group burst at groupMaxWaitMs without starving', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    const batches: InboundBatch[] = [];
    const batcher = new InboundBatcher({
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    // Send a message every 1500ms (< 2500ms quiet wait) until 8000ms max wait hits
    batcher.enqueue(makeMessage({ msgId: 'm0' }));
    for (let i = 1; i <= 5; i++) {
      await vi.advanceTimersByTimeAsync(1500); // t=1500, 3000, 4500, 6000, 7500
      batcher.enqueue(makeMessage({ msgId: `m${i}` }));
    }
    expect(batches).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(499); // t=7999
    expect(batches).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1); // t=8000 (hits groupMaxWaitMs)
    expect(batches).toHaveLength(1);
    expect(batches[0]!.items.map((i) => i.msgId)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4', 'm5']);

    batcher.dispose();
  });

  it('uses groupMentionWaitMs when mentionedBot and still coalesces immediate follow-up', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    const batches: InboundBatch[] = [];
    const batcher = new InboundBatcher({
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    batcher.enqueue(makeMessage({ msgId: 'm1', mentionedBot: true, text: '@大肥鱼' }));
    await vi.advanceTimersByTimeAsync(800);
    expect(batches).toHaveLength(0);

    batcher.enqueue(makeMessage({ msgId: 'm2', mentionedBot: false, text: '帮我看看这个问题' }));
    await vi.advanceTimersByTimeAsync(1499);
    expect(batches).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(batches).toHaveLength(1);
    expect(batches[0]!.items.map((i) => i.msgId)).toEqual(['m1', 'm2']);

    batcher.dispose();
  });

  it('waits quiet debounce after active turn finishes instead of cascading one-by-one', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    const batches: InboundBatch[] = [];
    let releaseFirstTurn!: () => void;
    let turnCount = 0;

    const batcher = new InboundBatcher({
      onBatch: async (batch) => {
        turnCount += 1;
        batches.push(batch);
        if (turnCount === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstTurn = resolve;
          });
        }
      },
    });

    batcher.enqueue(makeMessage({ msgId: 'm1', text: '第一波' }));
    await vi.advanceTimersByTimeAsync(2500);
    expect(batches).toHaveLength(1);

    // Arrive during processing of m1
    await vi.advanceTimersByTimeAsync(500); // t=3000
    batcher.enqueue(makeMessage({ msgId: 'm2', text: '中途补1' }));
    await vi.advanceTimersByTimeAsync(1000); // t=4000
    batcher.enqueue(makeMessage({ msgId: 'm3', text: '中途补2' }));

    // Finish turn 1 at t=4500 (only 500ms after m3; should NOT immediately flush!)
    await vi.advanceTimersByTimeAsync(500);
    releaseFirstTurn();
    await Promise.resolve();
    await Promise.resolve();
    expect(batches).toHaveLength(1);

    // Arrive another message during settle wait at t=5000
    await vi.advanceTimersByTimeAsync(500);
    batcher.enqueue(makeMessage({ msgId: 'm4', text: '刚结束又补一句' }));
    await vi.advanceTimersByTimeAsync(2499);
    expect(batches).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(batches).toHaveLength(2);
    expect(batches[1]!.items.map((i) => i.msgId)).toEqual(['m2', 'm3', 'm4']);

    batcher.dispose();
  });

  it('applies dynamic resolveTiming updates immediately to newly enqueued messages', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    let timing: BatchTimingConfig = {
      c2cWaitMs: 1500,
      c2cMaxWaitMs: 5000,
      groupWaitMs: 2500,
      groupMentionWaitMs: 1500,
      groupMaxWaitMs: 8000,
    };
    const batches: InboundBatch[] = [];
    const batcher = new InboundBatcher({
      resolveTiming: () => timing,
      onBatch: async (batch) => {
        batches.push(batch);
      },
    });

    timing = { ...timing, groupWaitMs: 4000 };
    batcher.enqueue(makeMessage({ msgId: 'm1' }));
    await vi.advanceTimersByTimeAsync(3999);
    expect(batches).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(batches).toHaveLength(1);

    batcher.dispose();
  });

  it('takePendingPrefix absorbs only contiguous matching prefix and preserves order and timing', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T10:00:00.000Z'));

    const batches: InboundBatch[] = [];
    let batcher!: InboundBatcher;
    let releaseFirstTurn!: () => void;

    batcher = new InboundBatcher({
      onBatch: async (batch) => {
        batches.push(batch);
        if (batches.length === 1) {
          await new Promise<void>((resolve) => {
            releaseFirstTurn = resolve;
          });
        }
      },
    });

    batcher.enqueue(makeMessage({ msgId: 'm0', text: '发张图' }));
    await vi.advanceTimersByTimeAsync(2500);
    expect(batches).toHaveLength(1);

    // Enqueue 4 items while m0 is preprocessing: m1 (plain), m2 (plain), m3 (has attachment - breaks prefix), m4 (plain)
    await vi.advanceTimersByTimeAsync(300);
    batcher.enqueue(makeMessage({ msgId: 'm1', text: '补充1' }));
    await vi.advanceTimersByTimeAsync(300);
    batcher.enqueue(makeMessage({ msgId: 'm2', text: '补充2' }));
    await vi.advanceTimersByTimeAsync(300);
    batcher.enqueue(makeMessage({
      msgId: 'm3',
      text: '新图片',
      attachments: [{ content_type: 'image/png', filename: 'a.png', size: 100, url: 'https://example.com/a.png' }],
    }));
    await vi.advanceTimersByTimeAsync(300);
    batcher.enqueue(makeMessage({ msgId: 'm4', text: 'm3之后的文字' }));

    const absorbed = batcher.takePendingPrefix('group:g1', (item) => item.attachments.length === 0);
    expect(absorbed.map((i) => i.msgId)).toEqual(['m1', 'm2']);

    releaseFirstTurn();
    await Promise.resolve();
    await Promise.resolve();
    expect(batches).toHaveLength(1);

    // Remaining m3 & m4 should flush together after remaining quiet wait (~2200ms since m4 at +1200ms)
    await vi.advanceTimersByTimeAsync(2500);
    expect(batches).toHaveLength(2);
    expect(batches[1]!.items.map((i) => i.msgId)).toEqual(['m3', 'm4']);

    batcher.dispose();
  });

  it('drain flushes active and queued-during-processing batches cleanly', async () => {
    vi.useFakeTimers();
    const batches: InboundBatch[] = [];
    let releaseFirst!: () => void;

    const batcher = new InboundBatcher({
      onBatch: async (batch) => {
        batches.push(batch);
        if (batches.length === 1) {
          await new Promise<void>((r) => {
            releaseFirst = r;
          });
        }
      },
    });

    batcher.enqueue(makeMessage({ msgId: 'm1' }));
    await vi.advanceTimersByTimeAsync(2500);
    expect(batches).toHaveLength(1);

    batcher.enqueue(makeMessage({ msgId: 'm2' }));
    const drainPromise = batcher.drain();
    releaseFirst();
    await drainPromise;

    expect(batches.map((b) => b.items.map((i) => i.msgId))).toEqual([['m1'], ['m2']]);
    batcher.dispose();
  });
});

describe('qq/inbound canAbsorbPendingFollowup', () => {
  const isAdmin = (id: string) => id === 'admin1';

  it('enforces privilege boundaries and rejects attachments, forwards, and stop phrases', () => {
    // Solo admin batch absorbs same admin plain text, rejects ordinary user
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'a2', senderId: 'admin1', text: '补充条件' }), {
        scope: 'group',
        currentIsSingleAdmin: true,
        adminSenderId: 'admin1',
        currentHasAdmin: true,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(true);
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'u1', senderId: 'user1', text: '插一句' }), {
        scope: 'group',
        currentIsSingleAdmin: true,
        adminSenderId: 'admin1',
        currentHasAdmin: true,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(false);

    // Ordinary batch absorbs ordinary text, rejects standalone admin message
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'u2', senderId: 'user2', text: '我也觉得' }), {
        scope: 'group',
        currentIsSingleAdmin: false,
        currentHasAdmin: false,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(true);
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'a1', senderId: 'admin1', text: '管理员指令' }), {
        scope: 'group',
        currentIsSingleAdmin: false,
        currentHasAdmin: false,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(false);

    // Mixed group batch (currentHasAdmin=true, mergeMixedGroup=true) absorbs admin plain text
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'a3', senderId: 'admin1', text: '哈哈哈' }), {
        scope: 'group',
        currentIsSingleAdmin: false,
        currentHasAdmin: true,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(true);

    // Rejects attachments, quoted attachments, forwarded raw payload, and natural stop phrases
    expect(
      canAbsorbPendingFollowup(
        makeMessage({
          msgId: 'att',
          senderId: 'user1',
          attachments: [{ content_type: 'image/png', filename: 'x.png', size: 1, url: 'https://x.test/x.png' }],
        }),
        { scope: 'group', currentIsSingleAdmin: false, currentHasAdmin: false, mergeMixedGroup: true, isAdmin },
      ),
    ).toBe(false);
    expect(
      canAbsorbPendingFollowup(
        makeMessage({
          msgId: 'qatt',
          senderId: 'user1',
          quotedAttachments: [{ type: 'image', url: 'https://x.test/q.png' }],
        }),
        { scope: 'group', currentIsSingleAdmin: false, currentHasAdmin: false, mergeMixedGroup: true, isAdmin },
      ),
    ).toBe(false);
    expect(
      canAbsorbPendingFollowup(
        makeMessage({
          msgId: 'fwd',
          senderId: 'user1',
          rawPayload: {
            forward_messages: [{ sender: { nickname: 'u' }, content: 'hi' }],
          },
        }),
        { scope: 'group', currentIsSingleAdmin: false, currentHasAdmin: false, mergeMixedGroup: true, isAdmin },
      ),
    ).toBe(false);
    expect(
      canAbsorbPendingFollowup(makeMessage({ msgId: 'stop', senderId: 'user1', text: '停下' }), {
        scope: 'group',
        currentIsSingleAdmin: false,
        currentHasAdmin: false,
        mergeMixedGroup: true,
        isAdmin,
      }),
    ).toBe(false);
  });
});

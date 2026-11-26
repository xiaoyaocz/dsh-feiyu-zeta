import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultSettings } from '../core/state.ts';
import { MemoryDistiller } from './distiller.ts';
import { MemoryEngine } from './engine.ts';

const tempDirs: string[] = [];
const openEngines: MemoryEngine[] = [];

afterEach(() => {
  while (openEngines.length) {
    try { openEngines.pop()!.close(); } catch { /* ignore */ }
  }
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('memory/distiller', () => {
  it('extracts structured memories, mood updates, and supersedes old facts via LLM stream', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'feiyu-distill-test-'));
    tempDirs.push(dir);
    const engine = new MemoryEngine(join(dir, 'companion.db'));
    openEngines.push(engine);
    const alice = engine.observePerson({ appId: 'a1', scope: 'c2c', openId: 'u1', rawName: '小明' });

    const oldMem = engine.addMemory({
      kind: 'preference',
      content: '小明以前喜欢喝拿铁',
      subjectPersonId: alice.id,
      audience: `person:${alice.id}`,
    });

    engine.recordTurn({
      conversationKey: 'qq:a1:c2c:u1',
      conversationLabel: '私聊 小明',
      scope: 'c2c',
      peerId: 'u1',
      speakerPersonIds: [alice.id],
      speakerName: '小明',
      userText: '我最近戒掉拿铁啦，改喝抹茶拿铁',
      assistantText: '哈哈记住了，下次点抹茶！',
    });

    const distilledJson = JSON.stringify({
      episodeSummary: '小明说最近从拿铁改喝抹茶拿铁了。',
      topics: ['饮品偏好', '抹茶'],
      mood: '被朋友小习惯逗笑，心情很轻快',
      personUpdates: [{ personId: alice.id, commStyle: '爱开玩笑' }],
      memories: [
        {
          action: 'supersede',
          kind: 'preference',
          content: '小明最近改喝抹茶拿铁了（不再喝普通拿铁）',
          subjectPersonId: alice.id,
          audience: `person:${alice.id}`,
          importance: 4,
          tags: ['抹茶', '饮品'],
          replacesId: oldMem.id,
        },
      ],
    });

    const fakeCtx = {
      get(service: string) {
        if (service !== 'llm') return undefined;
        return {
          async *stream() {
            yield { type: 'block-start', index: 0, blockType: 'text' };
            yield { type: 'text-delta', index: 0, text: distilledJson };
            yield { type: 'block-end', index: 0, block: { type: 'text', text: distilledJson } };
            yield { type: 'finish', reason: { kind: 'stop' } };
          },
        };
      },
    };

    const settings = defaultSettings();
    let capturedMood = '';
    const distiller = new MemoryDistiller({
      ctx: fakeCtx as never,
      engine,
      logger: { info() {}, warn() {}, error() {}, debug() {} },
      getSettings: () => settings,
      onMoodChanged: (m) => {
        capturedMood = m;
      },
      fallbackRoute: () => ({ provider: 'mock', model: 'mock-mini' }),
    });

    const added = await distiller.flushConversation('qq:a1:c2c:u1');
    expect(added).toBe(1);
    expect(capturedMood).toContain('轻快');
    expect(engine.getMemory(oldMem.id)?.status).toBe('superseded');
    expect(engine.listMemories({ personId: alice.id }).some((m) => m.content.includes('抹茶拿铁'))).toBe(true);
    expect(engine.getPerson(alice.id)?.commStyle).toBe('爱开玩笑');
    expect(engine.pendingConversationKeys()).toHaveLength(0);

    distiller.dispose();
    engine.close();
  });
});

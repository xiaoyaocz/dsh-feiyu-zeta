import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryEngine } from './engine.ts';

const tempDirs: string[] = [];
const openEngines: MemoryEngine[] = [];

function setupEngine() {
  const dir = mkdtempSync(join(tmpdir(), 'feiyu-mem-test-'));
  tempDirs.push(dir);
  const engine = new MemoryEngine(join(dir, 'companion.db'));
  openEngines.push(engine);
  return { dir, engine };
}

afterEach(() => {
  while (openEngines.length) {
    try { openEngines.pop()!.close(); } catch { /* ignore */ }
  }
  while (tempDirs.length) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('memory/engine', () => {
  it('supports CJK FTS5 search, cross-chat episodes, and audience privacy boundaries', () => {
    const { engine } = setupEngine();
    const alice = engine.observePerson({ appId: 'a1', scope: 'c2c', openId: 'u_alice', rawName: '林夕' });

    engine.recordTurn({
      conversationKey: 'qq:a1:c2c:u_alice',
      conversationLabel: '私聊 林夕',
      scope: 'c2c',
      peerId: 'u_alice',
      speakerPersonIds: [alice.id],
      speakerName: '林夕',
      userText: '我周五打算坐高铁去成都出差',
      assistantText: '哇，成都火锅记得带胃药哦',
    });

    engine.addMemory({
      kind: 'fact',
      content: '林夕周五要去成都出差并且超爱牛油火锅',
      subjectPersonId: alice.id,
      audience: 'shared',
      importance: 5,
    });

    engine.addMemory({
      kind: 'fact',
      content: '林夕私聊吐槽过老板加薪太慢',
      subjectPersonId: alice.id,
      audience: `person:${alice.id}`,
      importance: 4,
    });

    // FTS5 Chinese search
    const hits = engine.searchMemories('成都 火锅', 10);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]?.content).toContain('成都');

    // Cross-chat recall in a group without Alice should see shared memory, NOT Alice's person-private secret
    const stranger = engine.observePerson({ appId: 'a1', scope: 'group', openId: 'u_bob', rawName: '阿博' });
    const groupRecall = engine.recallForTurn({
      scope: 'group',
      peerId: 'g1',
      conversationKey: 'qq:a1:group:g1',
      speakerPersonIds: [stranger.id],
      queryText: '成都 老板',
      sharePrivateAcrossChats: false,
    });
    expect(groupRecall.memories.some((m) => m.content.includes('牛油火锅'))).toBe(true);
    expect(groupRecall.memories.some((m) => m.content.includes('加薪太慢'))).toBe(false);

    // Recall WITH Alice present CAN recall her personal memory when C2C/direct or sharePrivateAcrossChats is true
    const alicePrivate = engine.recallForTurn({
      scope: 'c2c',
      peerId: 'u_alice',
      conversationKey: 'qq:a1:c2c:u_alice',
      speakerPersonIds: [alice.id],
      queryText: '老板 加薪',
      sharePrivateAcrossChats: false,
    });
    expect(alicePrivate.memories.some((m) => m.content.includes('加薪太慢'))).toBe(true);

    engine.close();
  });

  it('links multiple OpenIDs across C2C and Group via linkPeople and exports clean SQLite snapshots', () => {
    const { dir, engine } = setupEngine();
    const pC2c = engine.observePerson({ appId: 'a1', scope: 'c2c', openId: 'open_c2c_1', rawName: '小张' });
    const pGroup = engine.observePerson({ appId: 'a1', scope: 'group', openId: 'open_grp_9', rawName: '张同学' });

    engine.addMemory({
      kind: 'preference',
      content: '张同学群里说过周末喜欢踢足球',
      subjectPersonId: pGroup.id,
      audience: `person:${pGroup.id}`,
      importance: 4,
    });

    const merged = engine.linkPeople(pC2c.id, pGroup.id);
    expect(merged.identities?.length).toBe(2);
    expect(merged.aliases).toContain('张同学');

    // Now C2C lookup finds the unified person and group memory!
    const foundByGroupId = engine.findPersonByOpenId('a1', 'group', 'open_grp_9');
    expect(foundByGroupId?.id).toBe(pC2c.id);
    const memories = engine.listMemories({ personId: pC2c.id });
    expect(memories.some((m) => m.content.includes('踢足球'))).toBe(true);

    // VACUUM INTO snapshot export
    const snapPath = join(dir, 'snap.db');
    engine.exportSnapshot(snapPath);
    expect(existsSync(snapPath)).toBe(true);
    const snapDb = new DatabaseSync(snapPath, { readOnly: true });
    const rows = snapDb.prepare('SELECT id FROM people').all();
    expect(rows.length).toBe(1);
    snapDb.close();

    engine.close();
  });
});

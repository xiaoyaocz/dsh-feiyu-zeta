import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
export class CompanionMemoryDb {
    filePath;
    db;
    closed = false;
    constructor(filePath) {
        this.filePath = filePath;
        if (filePath !== ':memory:') {
            mkdirSync(dirname(resolve(filePath)), { recursive: true });
        }
        this.db = new DatabaseSync(filePath);
        this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        aliases_json TEXT NOT NULL DEFAULT '[]',
        relationship TEXT NOT NULL DEFAULT '',
        impression TEXT NOT NULL DEFAULT '',
        comm_style TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        interaction_count INTEGER NOT NULL DEFAULT 0,
        first_seen_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS person_identities (
        app_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        open_id TEXT NOT NULL,
        person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
        raw_name TEXT,
        last_seen_at INTEGER NOT NULL,
        PRIMARY KEY (app_id, scope, open_id)
      );
      CREATE INDEX IF NOT EXISTS idx_person_identities_person ON person_identities(person_id);

      CREATE TABLE IF NOT EXISTS episodes (
        id TEXT PRIMARY KEY,
        conversation_key TEXT NOT NULL,
        conversation_label TEXT NOT NULL,
        scope TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        participant_ids_json TEXT NOT NULL DEFAULT '[]',
        audience TEXT NOT NULL,
        summary TEXT NOT NULL,
        raw_excerpt TEXT NOT NULL DEFAULT '',
        topics_json TEXT NOT NULL DEFAULT '[]',
        search_tokens TEXT NOT NULL DEFAULT '',
        mood TEXT NOT NULL DEFAULT '',
        source_session_id TEXT,
        occurred_at INTEGER NOT NULL,
        distilled INTEGER NOT NULL DEFAULT 0,
        forgotten INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_episodes_time ON episodes(forgotten, occurred_at DESC);
      CREATE INDEX IF NOT EXISTS idx_episodes_conv ON episodes(conversation_key, occurred_at DESC);

      CREATE VIRTUAL TABLE IF NOT EXISTS episodes_fts USING fts5(
        episode_id UNINDEXED,
        search_tokens,
        tokenize='unicode61'
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        content TEXT NOT NULL,
        subject_person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
        conversation_key TEXT,
        audience TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        search_tokens TEXT NOT NULL DEFAULT '',
        importance INTEGER NOT NULL DEFAULT 3,
        pinned INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        superseded_by TEXT,
        source_episode_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_recalled_at INTEGER,
        recall_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_memories_active ON memories(status, pinned DESC, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_memories_person ON memories(subject_person_id, status);

      CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
        memory_id UNINDEXED,
        search_tokens,
        tokenize='unicode61'
      );

      CREATE TABLE IF NOT EXISTS turn_buffer (
        id TEXT PRIMARY KEY,
        conversation_key TEXT NOT NULL,
        conversation_label TEXT NOT NULL,
        scope TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        speaker_person_id TEXT,
        speaker_name TEXT,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        occurred_at INTEGER NOT NULL,
        distilled INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_turn_buffer_pending ON turn_buffer(distilled, conversation_key, occurred_at ASC);
      CREATE INDEX IF NOT EXISTS idx_turn_buffer_conv_time ON turn_buffer(conversation_key, occurred_at DESC);

      CREATE TABLE IF NOT EXISTS conversation_handovers (
        conversation_key TEXT PRIMARY KEY,
        conversation_label TEXT NOT NULL,
        scope TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        ongoing_topics_json TEXT NOT NULL DEFAULT '[]',
        open_loops_json TEXT NOT NULL DEFAULT '[]',
        recent_excerpt TEXT NOT NULL DEFAULT '',
        previous_session_id TEXT,
        new_session_id TEXT,
        reason TEXT NOT NULL DEFAULT '',
        message_count INTEGER NOT NULL DEFAULT 0,
        token_count INTEGER NOT NULL DEFAULT 0,
        rotated_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_handovers_rotated ON conversation_handovers(rotated_at DESC);

      CREATE TABLE IF NOT EXISTS group_members (
        app_id TEXT NOT NULL,
        group_openid TEXT NOT NULL,
        member_openid TEXT NOT NULL,
        person_id TEXT REFERENCES people(id) ON DELETE SET NULL,
        display_name TEXT NOT NULL DEFAULT '',
        last_seen_at INTEGER NOT NULL,
        PRIMARY KEY (app_id, group_openid, member_openid)
      );
      CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(app_id, group_openid, last_seen_at DESC);

      CREATE TABLE IF NOT EXISTS proactive_messages (
        id TEXT PRIMARY KEY,
        conversation_key TEXT NOT NULL,
        scope TEXT NOT NULL,
        peer_id TEXT NOT NULL,
        source_kind TEXT NOT NULL,
        media_kind TEXT NOT NULL DEFAULT 'text',
        content TEXT NOT NULL,
        delivered_to_session INTEGER NOT NULL DEFAULT 0,
        sent_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_proactive_pending
        ON proactive_messages(conversation_key, delivered_to_session, sent_at ASC);

      INSERT OR IGNORE INTO group_members (app_id, group_openid, member_openid, person_id, display_name, last_seen_at)
      SELECT pi.app_id, tb.peer_id, pi.open_id, pi.person_id, COALESCE(p.display_name, pi.raw_name, ''), MAX(tb.occurred_at)
      FROM turn_buffer tb
      JOIN person_identities pi ON pi.person_id = tb.speaker_person_id AND pi.scope = 'group'
      LEFT JOIN people p ON p.id = pi.person_id
      WHERE tb.scope = 'group' AND tb.speaker_person_id IS NOT NULL
      GROUP BY pi.app_id, tb.peer_id, pi.open_id;
    `);
    }
    transaction(fn) {
        this.db.exec('BEGIN IMMEDIATE');
        try {
            const value = fn();
            this.db.exec('COMMIT');
            return value;
        }
        catch (error) {
            try {
                this.db.exec('ROLLBACK');
            }
            catch {
                // Ignore rollback failure after an aborted transaction.
            }
            throw error;
        }
    }
    exportSnapshot(destPath) {
        if (this.closed)
            throw new Error('记忆数据库已关闭');
        const resolved = resolve(destPath);
        mkdirSync(dirname(resolved), { recursive: true });
        this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        const escaped = resolved.replaceAll("'", "''");
        this.db.exec(`VACUUM INTO '${escaped}'`);
    }
    close() {
        if (this.closed)
            return;
        this.closed = true;
        try {
            this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        }
        catch {
            // Ignore checkpoint errors during shutdown.
        }
        this.db.close();
    }
}
//# sourceMappingURL=db.js.map
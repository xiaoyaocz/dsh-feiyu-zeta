import { randomUUID } from 'node:crypto';
import type { ChatScope } from '../types.ts';
import { CompanionMemoryDb } from './db.ts';
import { buildFtsQuery, tokenizeForSearch } from './tokenizer.ts';

export type MemoryKind = 'fact' | 'preference' | 'promise' | 'experience' | 'self_note';

export interface PersonIdentity {
  appId: string;
  scope: ChatScope;
  openId: string;
  rawName?: string;
  lastSeenAt: number;
}

export interface PersonRecord {
  id: string;
  displayName: string;
  aliases: string[];
  relationship: string;
  impression: string;
  commStyle: string;
  notes: string;
  interactionCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  updatedAt: number;
  identities?: PersonIdentity[];
}

export interface EpisodeRecord {
  id: string;
  conversationKey: string;
  conversationLabel: string;
  scope: 'c2c' | 'group' | 'life';
  peerId: string;
  participantIds: string[];
  audience: string;
  summary: string;
  rawExcerpt: string;
  topics: string[];
  mood: string;
  sourceSessionId?: string;
  occurredAt: number;
  distilled: boolean;
  forgotten: boolean;
}

export interface MemoryRecord {
  id: string;
  kind: MemoryKind;
  content: string;
  subjectPersonId?: string;
  subjectPersonName?: string;
  conversationKey?: string;
  audience: string;
  tags: string[];
  importance: number;
  pinned: boolean;
  status: 'active' | 'superseded' | 'forgotten';
  supersededBy?: string;
  sourceEpisodeId?: string;
  createdAt: number;
  updatedAt: number;
  lastRecalledAt?: number;
  recallCount: number;
}

export interface TurnBufferItem {
  id: string;
  conversationKey: string;
  conversationLabel: string;
  scope: 'c2c' | 'group' | 'life';
  peerId: string;
  speakerPersonId?: string;
  speakerName?: string;
  role: 'user' | 'assistant';
  content: string;
  occurredAt: number;
}

export interface GroupMemberRecord {
  appId: string;
  groupOpenId: string;
  memberOpenId: string;
  personId?: string;
  displayName: string;
  lastSeenAt: number;
}

export interface ConversationHandoverRecord {
  conversationKey: string;
  conversationLabel: string;
  scope: 'c2c' | 'group' | 'life';
  peerId: string;
  summary: string;
  ongoingTopics: string[];
  openLoops: string[];
  recentExcerpt: string;
  previousSessionId?: string;
  newSessionId?: string;
  reason: string;
  messageCount: number;
  tokenCount: number;
  rotatedAt: number;
  updatedAt: number;
}

export interface ProactiveMessageRecord {
  id: string;
  conversationKey: string;
  scope: 'c2c' | 'group';
  peerId: string;
  sourceKind: 'life' | 'cross-chat' | 'system';
  mediaKind: 'text' | 'image' | 'meme' | 'speech' | 'file';
  content: string;
  deliveredToSession: boolean;
  sentAt: number;
}

export interface RecallContext {
  scope: 'c2c' | 'group' | 'life';
  peerId: string;
  conversationKey: string;
  speakerPersonIds: string[];
  queryText: string;
  maxMemories?: number;
  maxEpisodes?: number;
  maxChars?: number;
  sharePrivateAcrossChats: boolean;
}

export interface RecallResult {
  people: PersonRecord[];
  memories: MemoryRecord[];
  episodes: EpisodeRecord[];
  formatted: string;
}

const EPISODE_MERGE_WINDOW_MS = 10 * 60 * 1000;
const HALF_LIFE_MS = 14 * 86_400_000;

function safeJsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isVisibleInContext(
  audience: string,
  ctx: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>,
): boolean {
  if (!audience || audience === 'shared') return true;
  if (ctx.scope === 'life') return true;
  if (audience === 'self') return false;
  if (audience.startsWith('group:')) {
    const gid = audience.slice('group:'.length);
    if (ctx.scope === 'c2c') return true;
    return ctx.scope === 'group' && ctx.peerId === gid;
  }
  if (audience.startsWith('person:')) {
    const pid = audience.slice('person:'.length);
    if (ctx.scope === 'c2c' && ctx.speakerPersonIds.includes(pid)) return true;
    return ctx.sharePrivateAcrossChats && ctx.scope === 'c2c';
  }
  return false;
}

function rowToPerson(row: Record<string, unknown>, identities?: PersonIdentity[]): PersonRecord {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
    aliases: safeJsonArray(row.aliases_json),
    relationship: String(row.relationship ?? ''),
    impression: String(row.impression ?? ''),
    commStyle: String(row.comm_style ?? ''),
    notes: String(row.notes ?? ''),
    interactionCount: Number(row.interaction_count ?? 0),
    firstSeenAt: Number(row.first_seen_at ?? 0),
    lastSeenAt: Number(row.last_seen_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    ...(identities ? { identities } : {}),
  };
}

function rowToEpisode(row: Record<string, unknown>): EpisodeRecord {
  return {
    id: String(row.id),
    conversationKey: String(row.conversation_key),
    conversationLabel: String(row.conversation_label),
    scope: String(row.scope) as EpisodeRecord['scope'],
    peerId: String(row.peer_id),
    participantIds: safeJsonArray(row.participant_ids_json),
    audience: String(row.audience),
    summary: String(row.summary),
    rawExcerpt: String(row.raw_excerpt ?? ''),
    topics: safeJsonArray(row.topics_json),
    mood: String(row.mood ?? ''),
    ...(typeof row.source_session_id === 'string' && row.source_session_id
      ? { sourceSessionId: row.source_session_id }
      : {}),
    occurredAt: Number(row.occurred_at ?? 0),
    distilled: Number(row.distilled ?? 0) === 1,
    forgotten: Number(row.forgotten ?? 0) === 1,
  };
}

function rowToMemory(row: Record<string, unknown>, personName?: string): MemoryRecord {
  return {
    id: String(row.id),
    kind: String(row.kind) as MemoryKind,
    content: String(row.content),
    ...(typeof row.subject_person_id === 'string' && row.subject_person_id
      ? { subjectPersonId: row.subject_person_id }
      : {}),
    ...(personName ? { subjectPersonName: personName } : {}),
    ...(typeof row.conversation_key === 'string' && row.conversation_key
      ? { conversationKey: row.conversation_key }
      : {}),
    audience: String(row.audience),
    tags: safeJsonArray(row.tags_json),
    importance: Number(row.importance ?? 3),
    pinned: Number(row.pinned ?? 0) === 1,
    status: String(row.status ?? 'active') as MemoryRecord['status'],
    ...(typeof row.superseded_by === 'string' && row.superseded_by
      ? { supersededBy: row.superseded_by }
      : {}),
    ...(typeof row.source_episode_id === 'string' && row.source_episode_id
      ? { sourceEpisodeId: row.source_episode_id }
      : {}),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
    ...(typeof row.last_recalled_at === 'number' ? { lastRecalledAt: row.last_recalled_at } : {}),
    recallCount: Number(row.recall_count ?? 0),
  };
}

function rowToHandover(row: Record<string, unknown>): ConversationHandoverRecord {
  return {
    conversationKey: String(row.conversation_key),
    conversationLabel: String(row.conversation_label),
    scope: String(row.scope) as ConversationHandoverRecord['scope'],
    peerId: String(row.peer_id),
    summary: String(row.summary ?? ''),
    ongoingTopics: safeJsonArray(row.ongoing_topics_json),
    openLoops: safeJsonArray(row.open_loops_json),
    recentExcerpt: String(row.recent_excerpt ?? ''),
    ...(typeof row.previous_session_id === 'string' && row.previous_session_id
      ? { previousSessionId: row.previous_session_id }
      : {}),
    ...(typeof row.new_session_id === 'string' && row.new_session_id
      ? { newSessionId: row.new_session_id }
      : {}),
    reason: String(row.reason ?? ''),
    messageCount: Number(row.message_count ?? 0),
    tokenCount: Number(row.token_count ?? 0),
    rotatedAt: Number(row.rotated_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

function relativeTimeLabel(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  const days = Math.floor(diff / 86_400_000);
  if (days === 1) return '昨天';
  if (days < 7) return `${days}天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

export class MemoryEngine {
  readonly db: CompanionMemoryDb;

  constructor(dbPath: string) {
    this.db = new CompanionMemoryDb(dbPath);
  }

  close(): void {
    this.db.close();
  }

  exportSnapshot(destPath: string): void {
    this.db.exportSnapshot(destPath);
  }

  // ── People & Multi-OpenID Linking ──

  observePerson(input: {
    appId: string;
    scope: ChatScope;
    openId: string;
    rawName?: string;
    seenAt?: number;
  }): PersonRecord {
    const seenAt = input.seenAt ?? Date.now();
    const cleanName = input.rawName?.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, 80);

    return this.db.transaction(() => {
      const existingMap = this.db.db
        .prepare('SELECT person_id, raw_name FROM person_identities WHERE app_id = ? AND scope = ? AND open_id = ?')
        .get(input.appId, input.scope, input.openId) as { person_id: string; raw_name?: string } | undefined;

      if (existingMap) {
        const personRow = this.db.db
          .prepare('SELECT * FROM people WHERE id = ?')
          .get(existingMap.person_id) as Record<string, unknown> | undefined;
        if (personRow) {
          const aliases = new Set(safeJsonArray(personRow.aliases_json));
          if (cleanName && cleanName !== String(personRow.display_name)) aliases.add(cleanName);
          const currentDisplay = String(personRow.display_name);
          const nextDisplay =
            cleanName && (currentDisplay.startsWith('群友 ') || currentDisplay.startsWith('用户 ') || currentDisplay === input.openId.slice(0, 8))
              ? cleanName
              : currentDisplay;

          this.db.db
            .prepare('UPDATE person_identities SET raw_name = COALESCE(?, raw_name), last_seen_at = MAX(last_seen_at, ?) WHERE app_id = ? AND scope = ? AND open_id = ?')
            .run(cleanName ?? null, seenAt, input.appId, input.scope, input.openId);
          this.db.db
            .prepare('UPDATE people SET display_name = ?, aliases_json = ?, last_seen_at = MAX(last_seen_at, ?), updated_at = MAX(updated_at, ?) WHERE id = ?')
            .run(nextDisplay, JSON.stringify([...aliases].slice(0, 20)), seenAt, seenAt, existingMap.person_id);

          return this.getPerson(existingMap.person_id)!;
        }
      }

      const personId = `p_${randomUUID().slice(0, 12)}`;
      const fallbackName = cleanName || (input.scope === 'group' ? `群友 ${input.openId.slice(0, 6)}` : `朋友 ${input.openId.slice(0, 6)}`);
      this.db.db
        .prepare(
          `INSERT INTO people (id, display_name, aliases_json, relationship, impression, comm_style, notes, interaction_count, first_seen_at, last_seen_at, updated_at)
           VALUES (?, ?, ?, '', '', '', '', 0, ?, ?, ?)`,
        )
        .run(personId, fallbackName, JSON.stringify(cleanName ? [cleanName] : []), seenAt, seenAt, seenAt);

      this.db.db
        .prepare(
          `INSERT OR REPLACE INTO person_identities (app_id, scope, open_id, person_id, raw_name, last_seen_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(input.appId, input.scope, input.openId, personId, cleanName ?? null, seenAt);

      return this.getPerson(personId)!;
    });
  }

  getPerson(personId: string): PersonRecord | undefined {
    const row = this.db.db.prepare('SELECT * FROM people WHERE id = ?').get(personId) as Record<string, unknown> | undefined;
    if (!row) return undefined;
    const idRows = this.db.db
      .prepare('SELECT app_id, scope, open_id, raw_name, last_seen_at FROM person_identities WHERE person_id = ? ORDER BY last_seen_at DESC')
      .all(personId) as Array<Record<string, unknown>>;
    const identities: PersonIdentity[] = idRows.map((r) => ({
      appId: String(r.app_id),
      scope: String(r.scope) as ChatScope,
      openId: String(r.open_id),
      ...(typeof r.raw_name === 'string' && r.raw_name ? { rawName: r.raw_name } : {}),
      lastSeenAt: Number(r.last_seen_at ?? 0),
    }));
    return rowToPerson(row, identities);
  }

  findPersonByOpenId(appId: string, scope: ChatScope, openId: string): PersonRecord | undefined {
    const mapRow = this.db.db
      .prepare('SELECT person_id FROM person_identities WHERE app_id = ? AND scope = ? AND open_id = ?')
      .get(appId, scope, openId) as { person_id?: string } | undefined;
    return mapRow?.person_id ? this.getPerson(mapRow.person_id) : undefined;
  }

  observeGroupMember(input: {
    appId: string;
    groupOpenId: string;
    memberOpenId: string;
    personId?: string;
    displayName?: string;
    seenAt?: number;
  }): void {
    if (!input.appId || !input.groupOpenId || !input.memberOpenId) return;
    const seenAt = input.seenAt ?? Date.now();
    const cleanName = input.displayName?.replace(/[\u0000-\u001f\u007f]/gu, ' ').trim().slice(0, 80) ?? '';
    this.db.db
      .prepare(
        `INSERT INTO group_members (app_id, group_openid, member_openid, person_id, display_name, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(app_id, group_openid, member_openid) DO UPDATE SET
           person_id = COALESCE(excluded.person_id, group_members.person_id),
           display_name = CASE WHEN excluded.display_name != '' THEN excluded.display_name ELSE group_members.display_name END,
           last_seen_at = MAX(group_members.last_seen_at, excluded.last_seen_at)`,
      )
      .run(input.appId, input.groupOpenId, input.memberOpenId, input.personId ?? null, cleanName, seenAt);
  }

  listGroupMembers(appId?: string, groupOpenId?: string): GroupMemberRecord[] {
    const conditions: string[] = [];
    const params: string[] = [];
    if (appId) {
      conditions.push('gm.app_id = ?');
      params.push(appId);
    }
    if (groupOpenId) {
      conditions.push('gm.group_openid = ?');
      params.push(groupOpenId);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db.db
      .prepare(
        `SELECT gm.*, p.display_name AS person_display_name
         FROM group_members gm
         LEFT JOIN people p ON gm.person_id = p.id
         ${where}
         ORDER BY gm.last_seen_at DESC`,
      )
      .all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const personName = typeof r.person_display_name === 'string' ? r.person_display_name.trim() : '';
      const rawName = typeof r.display_name === 'string' ? r.display_name.trim() : '';
      return {
        appId: String(r.app_id),
        groupOpenId: String(r.group_openid),
        memberOpenId: String(r.member_openid),
        ...(typeof r.person_id === 'string' && r.person_id ? { personId: r.person_id } : {}),
        displayName: personName || rawName || String(r.member_openid).slice(0, 8),
        lastSeenAt: Number(r.last_seen_at ?? 0),
      };
    });
  }

  listPeople(query = ''): PersonRecord[] {
    const q = query.trim().toLowerCase();
    const rows = this.db.db.prepare('SELECT * FROM people ORDER BY last_seen_at DESC').all() as Array<Record<string, unknown>>;
    const idRows = this.db.db.prepare('SELECT * FROM person_identities').all() as Array<Record<string, unknown>>;
    const byPerson = new Map<string, PersonIdentity[]>();
    for (const r of idRows) {
      const pid = String(r.person_id);
      const list = byPerson.get(pid) ?? [];
      list.push({
        appId: String(r.app_id),
        scope: String(r.scope) as ChatScope,
        openId: String(r.open_id),
        ...(typeof r.raw_name === 'string' && r.raw_name ? { rawName: r.raw_name } : {}),
        lastSeenAt: Number(r.last_seen_at ?? 0),
      });
      byPerson.set(pid, list);
    }

    return rows
      .map((r) => rowToPerson(r, byPerson.get(String(r.id)) ?? []))
      .filter((p) => {
        if (!q) return true;
        const haystack = [p.displayName, ...p.aliases, p.relationship, p.impression, p.notes, ...(p.identities?.map((i) => i.openId) ?? [])]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
  }

  updatePerson(
    personId: string,
    patch: Partial<Pick<PersonRecord, 'displayName' | 'aliases' | 'relationship' | 'impression' | 'commStyle' | 'notes'>>,
  ): PersonRecord {
    const existing = this.getPerson(personId);
    if (!existing) throw new Error('人物不存在');
    const now = Date.now();
    const displayName = patch.displayName?.trim().slice(0, 80) || existing.displayName;
    const aliases = patch.aliases ? [...new Set(patch.aliases.map((s) => s.trim()).filter(Boolean))].slice(0, 20) : existing.aliases;
    const relationship = patch.relationship !== undefined ? patch.relationship.trim().slice(0, 300) : existing.relationship;
    const impression = patch.impression !== undefined ? patch.impression.trim().slice(0, 800) : existing.impression;
    const commStyle = patch.commStyle !== undefined ? patch.commStyle.trim().slice(0, 400) : existing.commStyle;
    const notes = patch.notes !== undefined ? patch.notes.trim().slice(0, 1200) : existing.notes;

    this.db.db
      .prepare(
        `UPDATE people
         SET display_name = ?, aliases_json = ?, relationship = ?, impression = ?, comm_style = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(displayName, JSON.stringify(aliases), relationship, impression, commStyle, notes, now, personId);

    return this.getPerson(personId)!;
  }

  /**
   * Link/merge `sourcePersonId` into `targetPersonId` (e.g. unifying a friend's group openid and C2C openid).
   */
  linkPeople(targetPersonId: string, sourcePersonId: string): PersonRecord {
    if (targetPersonId === sourcePersonId) throw new Error('不能把同一个人合并给自己');
    return this.db.transaction(() => {
      const target = this.getPerson(targetPersonId);
      const source = this.getPerson(sourcePersonId);
      if (!target || !source) throw new Error('要关联的人物不存在');

      const now = Date.now();
      const aliases = [...new Set([...target.aliases, source.displayName, ...source.aliases].filter((x) => x && x !== target.displayName))].slice(0, 20);
      const relationship = target.relationship || source.relationship;
      const impression = [target.impression, source.impression].filter(Boolean).join('；').slice(0, 800);
      const commStyle = target.commStyle || source.commStyle;
      const notes = [target.notes, source.notes].filter(Boolean).join('\n').slice(0, 1200);

      this.db.db
        .prepare('UPDATE person_identities SET person_id = ? WHERE person_id = ?')
        .run(targetPersonId, sourcePersonId);

      this.db.db
        .prepare("UPDATE memories SET subject_person_id = ?, audience = CASE WHEN audience = ? THEN ? ELSE audience END, updated_at = ? WHERE subject_person_id = ? OR audience = ?")
        .run(targetPersonId, `person:${sourcePersonId}`, `person:${targetPersonId}`, now, sourcePersonId, `person:${sourcePersonId}`);

      const episodeRows = this.db.db
        .prepare('SELECT id, participant_ids_json, audience FROM episodes')
        .all() as Array<{ id: string; participant_ids_json: string; audience: string }>;
      for (const ep of episodeRows) {
        const ids = safeJsonArray(ep.participant_ids_json);
        const changedIds = ids.includes(sourcePersonId);
        const nextAudience = ep.audience === `person:${sourcePersonId}` ? `person:${targetPersonId}` : ep.audience;
        if (changedIds || nextAudience !== ep.audience) {
          const mergedIds = [...new Set(ids.map((id) => (id === sourcePersonId ? targetPersonId : id)))];
          this.db.db
            .prepare('UPDATE episodes SET participant_ids_json = ?, audience = ? WHERE id = ?')
            .run(JSON.stringify(mergedIds), nextAudience, ep.id);
        }
      }

      this.db.db
        .prepare('UPDATE turn_buffer SET speaker_person_id = ? WHERE speaker_person_id = ?')
        .run(targetPersonId, sourcePersonId);
      this.db.db
        .prepare('UPDATE group_members SET person_id = ? WHERE person_id = ?')
        .run(targetPersonId, sourcePersonId);

      this.db.db
        .prepare(
          `UPDATE people
           SET aliases_json = ?, relationship = ?, impression = ?, comm_style = ?, notes = ?,
               interaction_count = interaction_count + ?, first_seen_at = MIN(first_seen_at, ?),
               last_seen_at = MAX(last_seen_at, ?), updated_at = ?
           WHERE id = ?`,
        )
        .run(
          JSON.stringify(aliases),
          relationship,
          impression,
          commStyle,
          notes,
          source.interactionCount,
          source.firstSeenAt,
          source.lastSeenAt,
          now,
          targetPersonId,
        );

      this.db.db.prepare('DELETE FROM people WHERE id = ?').run(sourcePersonId);
      return this.getPerson(targetPersonId)!;
    });
  }

  // ── Instant Turn Recording & Episodes ──

  recordTurn(input: {
    conversationKey: string;
    conversationLabel: string;
    scope: 'c2c' | 'group' | 'life';
    peerId: string;
    speakerPersonIds: string[];
    speakerName?: string;
    userText: string;
    assistantText: string;
    mood?: string;
    sourceSessionId?: string;
    occurredAt?: number;
  }): EpisodeRecord {
    const now = input.occurredAt ?? Date.now();
    const userExcerpt = input.userText.trim().slice(0, 1500);
    const assistantExcerpt = input.assistantText.trim().slice(0, 1500);
    const primaryPersonId = input.speakerPersonIds[0];

    const audience =
      input.scope === 'life'
        ? 'self'
        : input.scope === 'group'
          ? `group:${input.peerId}`
          : primaryPersonId
            ? `person:${primaryPersonId}`
            : 'shared';

    return this.db.transaction(() => {
      if (userExcerpt) {
        this.db.db
          .prepare(
            `INSERT INTO turn_buffer (id, conversation_key, conversation_label, scope, peer_id, speaker_person_id, speaker_name, role, content, occurred_at, distilled)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'user', ?, ?, 0)`,
          )
          .run(
            `tb_${randomUUID().slice(0, 12)}`,
            input.conversationKey,
            input.conversationLabel,
            input.scope,
            input.peerId,
            primaryPersonId ?? null,
            input.speakerName ?? null,
            userExcerpt,
            now,
          );
      }
      if (assistantExcerpt) {
        this.db.db
          .prepare(
            `INSERT INTO turn_buffer (id, conversation_key, conversation_label, scope, peer_id, speaker_person_id, speaker_name, role, content, occurred_at, distilled)
             VALUES (?, ?, ?, ?, ?, NULL, NULL, 'assistant', ?, ?, 0)`,
          )
          .run(
            `tb_${randomUUID().slice(0, 12)}`,
            input.conversationKey,
            input.conversationLabel,
            input.scope,
            input.peerId,
            assistantExcerpt,
            now + 1,
          );
      }

      for (const pid of new Set(input.speakerPersonIds)) {
        this.db.db
          .prepare('UPDATE people SET interaction_count = interaction_count + 1, last_seen_at = MAX(last_seen_at, ?) WHERE id = ?')
          .run(now, pid);
      }

      const line = [
        userExcerpt ? `${input.speakerName || '对方'}：${userExcerpt.slice(0, 180)}` : '',
        assistantExcerpt ? `我：${assistantExcerpt.slice(0, 180)}` : '',
      ]
        .filter(Boolean)
        .join(' → ');

      const recentRow = this.db.db
        .prepare(
          `SELECT * FROM episodes
           WHERE conversation_key = ? AND distilled = 0 AND forgotten = 0 AND occurred_at >= ?
           ORDER BY occurred_at DESC LIMIT 1`,
        )
        .get(input.conversationKey, now - EPISODE_MERGE_WINDOW_MS) as Record<string, unknown> | undefined;

      if (recentRow) {
        const epId = String(recentRow.id);
        const existingParticipants = safeJsonArray(recentRow.participant_ids_json);
        const mergedParticipants = [...new Set([...existingParticipants, ...input.speakerPersonIds])];
        const prevExcerpt = String(recentRow.raw_excerpt ?? '');
        const nextExcerpt = [prevExcerpt, line].filter(Boolean).join('\n').slice(-2400);
        const nextSummary = `${input.conversationLabel}的近期对话：${line}`.slice(0, 400);
        const tokens = tokenizeForSearch(`${input.conversationLabel} ${nextSummary} ${nextExcerpt}`);

        this.db.db
          .prepare(
            `UPDATE episodes
             SET conversation_label = ?, participant_ids_json = ?, summary = ?, raw_excerpt = ?, search_tokens = ?, mood = COALESCE(NULLIF(?, ''), mood), occurred_at = ?
             WHERE id = ?`,
          )
          .run(
            input.conversationLabel,
            JSON.stringify(mergedParticipants),
            nextSummary,
            nextExcerpt,
            tokens,
            input.mood ?? '',
            now,
            epId,
          );
        this.db.db.prepare('DELETE FROM episodes_fts WHERE episode_id = ?').run(epId);
        this.db.db.prepare('INSERT INTO episodes_fts (episode_id, search_tokens) VALUES (?, ?)').run(epId, tokens);
        return rowToEpisode(this.db.db.prepare('SELECT * FROM episodes WHERE id = ?').get(epId) as Record<string, unknown>);
      }

      const epId = `ep_${randomUUID().slice(0, 12)}`;
      const summary = `${input.conversationLabel}：${line}`.slice(0, 400);
      const rawExcerpt = line.slice(0, 2400);
      const tokens = tokenizeForSearch(`${input.conversationLabel} ${summary} ${rawExcerpt}`);
      this.db.db
        .prepare(
          `INSERT INTO episodes (id, conversation_key, conversation_label, scope, peer_id, participant_ids_json, audience, summary, raw_excerpt, topics_json, search_tokens, mood, source_session_id, occurred_at, distilled, forgotten)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, 0, 0)`,
        )
        .run(
          epId,
          input.conversationKey,
          input.conversationLabel,
          input.scope,
          input.peerId,
          JSON.stringify([...new Set(input.speakerPersonIds)]),
          audience,
          summary,
          rawExcerpt,
          tokens,
          input.mood ?? '',
          input.sourceSessionId ?? null,
          now,
        );
      this.db.db.prepare('INSERT INTO episodes_fts (episode_id, search_tokens) VALUES (?, ?)').run(epId, tokens);
      return rowToEpisode(this.db.db.prepare('SELECT * FROM episodes WHERE id = ?').get(epId) as Record<string, unknown>);
    });
  }

  getPendingTurns(conversationKey?: string, limit = 30): TurnBufferItem[] {
    const sql = conversationKey
      ? 'SELECT * FROM turn_buffer WHERE distilled = 0 AND conversation_key = ? ORDER BY occurred_at ASC LIMIT ?'
      : 'SELECT * FROM turn_buffer WHERE distilled = 0 ORDER BY occurred_at ASC LIMIT ?';
    const rows = (conversationKey
      ? this.db.db.prepare(sql).all(conversationKey, limit)
      : this.db.db.prepare(sql).all(limit)) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      conversationKey: String(r.conversation_key),
      conversationLabel: String(r.conversation_label),
      scope: String(r.scope) as TurnBufferItem['scope'],
      peerId: String(r.peer_id),
      ...(typeof r.speaker_person_id === 'string' && r.speaker_person_id ? { speakerPersonId: r.speaker_person_id } : {}),
      ...(typeof r.speaker_name === 'string' && r.speaker_name ? { speakerName: r.speaker_name } : {}),
      role: String(r.role) as 'user' | 'assistant',
      content: String(r.content),
      occurredAt: Number(r.occurred_at ?? 0),
    }));
  }

  pendingConversationKeys(): string[] {
    const rows = this.db.db
      .prepare('SELECT DISTINCT conversation_key FROM turn_buffer WHERE distilled = 0')
      .all() as Array<{ conversation_key: string }>;
    return rows.map((r) => r.conversation_key);
  }

  getRecentTurns(conversationKey: string, limit = 16): TurnBufferItem[] {
    const capped = Math.min(100, Math.max(1, limit));
    const rows = this.db.db
      .prepare('SELECT * FROM turn_buffer WHERE conversation_key = ? ORDER BY occurred_at DESC LIMIT ?')
      .all(conversationKey, capped) as Array<Record<string, unknown>>;
    return rows.reverse().map((r) => ({
      id: String(r.id),
      conversationKey: String(r.conversation_key),
      conversationLabel: String(r.conversation_label),
      scope: String(r.scope) as TurnBufferItem['scope'],
      peerId: String(r.peer_id),
      ...(typeof r.speaker_person_id === 'string' && r.speaker_person_id ? { speakerPersonId: r.speaker_person_id } : {}),
      ...(typeof r.speaker_name === 'string' && r.speaker_name ? { speakerName: r.speaker_name } : {}),
      role: String(r.role) as 'user' | 'assistant',
      content: String(r.content),
      occurredAt: Number(r.occurred_at ?? 0),
    }));
  }

  getConversationActivity(
    conversationKey: string,
    sinceMs = 0,
  ): { turnCount: number; firstTurnAt?: number; lastTurnAt?: number } {
    const row = this.db.db
      .prepare(
        'SELECT COUNT(*) AS c, MIN(occurred_at) AS first_at, MAX(occurred_at) AS last_at FROM turn_buffer WHERE conversation_key = ? AND occurred_at > ?',
      )
      .get(conversationKey, sinceMs) as { c?: number; first_at?: number | null; last_at?: number | null } | undefined;
    return {
      turnCount: Number(row?.c ?? 0),
      ...(typeof row?.first_at === 'number' && row.first_at > 0 ? { firstTurnAt: row.first_at } : {}),
      ...(typeof row?.last_at === 'number' && row.last_at > 0 ? { lastTurnAt: row.last_at } : {}),
    };
  }

  saveHandover(
    input: Omit<ConversationHandoverRecord, 'updatedAt'> & { updatedAt?: number },
  ): ConversationHandoverRecord {
    const updatedAt = input.updatedAt ?? Date.now();
    const summary = input.summary.trim().slice(0, 800);
    const ongoingTopics = [...new Set(input.ongoingTopics.map((s) => s.trim()).filter(Boolean))].slice(0, 8);
    const openLoops = [...new Set(input.openLoops.map((s) => s.trim()).filter(Boolean))].slice(0, 8);
    const recentExcerpt = input.recentExcerpt.trim().slice(0, 2200);

    this.db.db
      .prepare(
        `INSERT INTO conversation_handovers (
           conversation_key, conversation_label, scope, peer_id, summary,
           ongoing_topics_json, open_loops_json, recent_excerpt,
           previous_session_id, new_session_id, reason, message_count, token_count, rotated_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(conversation_key) DO UPDATE SET
           conversation_label = excluded.conversation_label,
           scope = excluded.scope,
           peer_id = excluded.peer_id,
           summary = excluded.summary,
           ongoing_topics_json = excluded.ongoing_topics_json,
           open_loops_json = excluded.open_loops_json,
           recent_excerpt = excluded.recent_excerpt,
           previous_session_id = excluded.previous_session_id,
           new_session_id = excluded.new_session_id,
           reason = excluded.reason,
           message_count = excluded.message_count,
           token_count = excluded.token_count,
           rotated_at = excluded.rotated_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        input.conversationKey,
        input.conversationLabel,
        input.scope,
        input.peerId,
        summary,
        JSON.stringify(ongoingTopics),
        JSON.stringify(openLoops),
        recentExcerpt,
        input.previousSessionId ?? null,
        input.newSessionId ?? null,
        input.reason,
        Math.max(0, Math.round(input.messageCount)),
        Math.max(0, Math.round(input.tokenCount)),
        input.rotatedAt,
        updatedAt,
      );

    return this.getHandover(input.conversationKey)!;
  }

  getHandover(conversationKey: string): ConversationHandoverRecord | undefined {
    const row = this.db.db
      .prepare('SELECT * FROM conversation_handovers WHERE conversation_key = ?')
      .get(conversationKey) as Record<string, unknown> | undefined;
    return row ? rowToHandover(row) : undefined;
  }

  listHandovers(limit = 50): ConversationHandoverRecord[] {
    const capped = Math.min(200, Math.max(1, limit));
    const rows = this.db.db
      .prepare('SELECT * FROM conversation_handovers ORDER BY rotated_at DESC LIMIT ?')
      .all(capped) as Array<Record<string, unknown>>;
    return rows.map(rowToHandover);
  }

  deleteHandover(conversationKey: string): boolean {
    const info = this.db.db
      .prepare('DELETE FROM conversation_handovers WHERE conversation_key = ?')
      .run(conversationKey);
    return Number(info.changes ?? 0) > 0;
  }

  recordHandoverEpisode(input: {
    conversationKey: string;
    conversationLabel: string;
    scope: 'c2c' | 'group' | 'life';
    peerId: string;
    summary: string;
    topics?: string[];
    rawExcerpt?: string;
    sourceSessionId?: string;
    occurredAt?: number;
  }): EpisodeRecord {
    const now = input.occurredAt ?? Date.now();
    const epId = `ep_${randomUUID().slice(0, 12)}`;
    const summary = input.summary.trim().slice(0, 500);
    const topics = [...new Set((input.topics ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, 8);
    const rawExcerpt = (input.rawExcerpt ?? '').trim().slice(0, 2400);

    let audience = 'shared';
    let participantIds: string[] = [];
    if (input.scope === 'life') {
      audience = 'self';
    } else if (input.scope === 'group') {
      audience = `group:${input.peerId}`;
    } else {
      const person = this.db.db
        .prepare('SELECT person_id FROM person_identities WHERE scope = ? AND open_id = ? LIMIT 1')
        .get('c2c', input.peerId) as { person_id?: string } | undefined;
      if (person?.person_id) {
        audience = `person:${person.person_id}`;
        participantIds = [person.person_id];
      }
    }

    const tokens = tokenizeForSearch(`${input.conversationLabel} ${summary} ${topics.join(' ')} ${rawExcerpt}`);
    return this.db.transaction(() => {
      this.db.db
        .prepare(
          `INSERT INTO episodes (id, conversation_key, conversation_label, scope, peer_id, participant_ids_json, audience, summary, raw_excerpt, topics_json, search_tokens, mood, source_session_id, occurred_at, distilled, forgotten)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 1, 0)`,
        )
        .run(
          epId,
          input.conversationKey,
          input.conversationLabel,
          input.scope,
          input.peerId,
          JSON.stringify(participantIds),
          audience,
          summary,
          rawExcerpt,
          JSON.stringify(topics),
          tokens,
          input.sourceSessionId ?? null,
          now,
        );
      this.db.db.prepare('INSERT INTO episodes_fts (episode_id, search_tokens) VALUES (?, ?)').run(epId, tokens);
      return rowToEpisode(this.db.db.prepare('SELECT * FROM episodes WHERE id = ?').get(epId) as Record<string, unknown>);
    });
  }

  markTurnsDistilled(
    conversationKey: string,
    turnIds: string[],
    episodeSummary?: string,
    topics?: string[],
    mood?: string,
  ): string | undefined {
    if (!turnIds.length) return undefined;
    return this.db.transaction(() => {
      const stmt = this.db.db.prepare('UPDATE turn_buffer SET distilled = 1 WHERE id = ?');
      for (const id of turnIds) stmt.run(id);

      const latestEp = this.db.db
        .prepare(
          'SELECT * FROM episodes WHERE conversation_key = ? AND forgotten = 0 ORDER BY occurred_at DESC LIMIT 1',
        )
        .get(conversationKey) as Record<string, unknown> | undefined;
      if (!latestEp) return undefined;

      const epId = String(latestEp.id);
      const nextSummary = episodeSummary?.trim().slice(0, 500) || String(latestEp.summary);
      const nextTopics = topics?.length ? topics.slice(0, 8) : safeJsonArray(latestEp.topics_json);
      const tokens = tokenizeForSearch(`${String(latestEp.conversation_label)} ${nextSummary} ${nextTopics.join(' ')} ${String(latestEp.raw_excerpt ?? '')}`);

      this.db.db
        .prepare(
          `UPDATE episodes
           SET summary = ?, topics_json = ?, mood = COALESCE(NULLIF(?, ''), mood), search_tokens = ?, distilled = 1
           WHERE id = ?`,
        )
        .run(nextSummary, JSON.stringify(nextTopics), mood ?? '', tokens, epId);
      this.db.db.prepare('DELETE FROM episodes_fts WHERE episode_id = ?').run(epId);
      this.db.db.prepare('INSERT INTO episodes_fts (episode_id, search_tokens) VALUES (?, ?)').run(epId, tokens);
      return epId;
    });
  }

  // ── Long-Term Memories CRUD ──

  addMemory(input: {
    kind: MemoryKind;
    content: string;
    subjectPersonId?: string;
    conversationKey?: string;
    audience?: string;
    tags?: string[];
    importance?: number;
    pinned?: boolean;
    sourceEpisodeId?: string;
    supersedesId?: string;
  }): MemoryRecord {
    const content = input.content.trim().slice(0, 1200);
    if (!content) throw new Error('记忆内容不能为空');
    const now = Date.now();
    const importance = Math.min(5, Math.max(1, Math.round(input.importance ?? 3)));
    const tags = [...new Set((input.tags ?? []).map((t) => t.trim()).filter(Boolean))].slice(0, 12);
    const audience = input.audience?.trim() || (input.subjectPersonId ? `person:${input.subjectPersonId}` : 'shared');

    return this.db.transaction(() => {
      // Exact duplicate guard among active memories
      const duplicate = this.db.db
        .prepare("SELECT id FROM memories WHERE status = 'active' AND content = ? AND audience = ? LIMIT 1")
        .get(content, audience) as { id?: string } | undefined;
      if (duplicate?.id) {
        return this.getMemory(duplicate.id)!;
      }

      const id = `mem_${randomUUID().slice(0, 12)}`;
      const person = input.subjectPersonId ? this.getPerson(input.subjectPersonId) : undefined;
      const tokens = tokenizeForSearch(`${content} ${tags.join(' ')} ${person?.displayName ?? ''}`);

      this.db.db
        .prepare(
          `INSERT INTO memories (id, kind, content, subject_person_id, conversation_key, audience, tags_json, search_tokens, importance, pinned, status, source_episode_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
        )
        .run(
          id,
          input.kind,
          content,
          input.subjectPersonId ?? null,
          input.conversationKey ?? null,
          audience,
          JSON.stringify(tags),
          tokens,
          importance,
          input.pinned ? 1 : 0,
          input.sourceEpisodeId ?? null,
          now,
          now,
        );
      this.db.db.prepare('INSERT INTO memories_fts (memory_id, search_tokens) VALUES (?, ?)').run(id, tokens);

      if (input.supersedesId) {
        this.db.db
          .prepare("UPDATE memories SET status = 'superseded', superseded_by = ?, updated_at = ? WHERE id = ? AND status = 'active'")
          .run(id, now, input.supersedesId);
      }

      return this.getMemory(id)!;
    });
  }

  getMemory(id: string): MemoryRecord | undefined {
    const row = this.db.db
      .prepare(
        `SELECT m.*, p.display_name AS person_name
         FROM memories m LEFT JOIN people p ON m.subject_person_id = p.id
         WHERE m.id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? rowToMemory(row, typeof row.person_name === 'string' ? row.person_name : undefined) : undefined;
  }

  updateMemory(
    id: string,
    patch: {
      content?: string;
      kind?: MemoryKind;
      audience?: string;
      tags?: string[];
      importance?: number;
      pinned?: boolean;
      subjectPersonId?: string | null;
    },
  ): MemoryRecord {
    return this.db.transaction(() => {
      const old = this.getMemory(id);
      if (!old) throw new Error('记忆不存在');
      const now = Date.now();
      const content = patch.content !== undefined ? patch.content.trim().slice(0, 1200) : old.content;
      if (!content) throw new Error('记忆内容不能为空');
      const kind = patch.kind ?? old.kind;
      const audience = patch.audience?.trim() || old.audience;
      const tags = patch.tags ? [...new Set(patch.tags.map((t) => t.trim()).filter(Boolean))].slice(0, 12) : old.tags;
      const importance = patch.importance !== undefined ? Math.min(5, Math.max(1, Math.round(patch.importance))) : old.importance;
      const pinned = patch.pinned !== undefined ? patch.pinned : old.pinned;
      const subjectPersonId = patch.subjectPersonId === null ? undefined : patch.subjectPersonId ?? old.subjectPersonId;
      const person = subjectPersonId ? this.getPerson(subjectPersonId) : undefined;
      const tokens = tokenizeForSearch(`${content} ${tags.join(' ')} ${person?.displayName ?? ''}`);

      this.db.db
        .prepare(
          `UPDATE memories
           SET kind = ?, content = ?, subject_person_id = ?, audience = ?, tags_json = ?, search_tokens = ?, importance = ?, pinned = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(kind, content, subjectPersonId ?? null, audience, JSON.stringify(tags), tokens, importance, pinned ? 1 : 0, now, id);
      this.db.db.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(id);
      this.db.db.prepare('INSERT INTO memories_fts (memory_id, search_tokens) VALUES (?, ?)').run(id, tokens);
      return this.getMemory(id)!;
    });
  }

  forgetMemory(id: string): boolean {
    return this.db.transaction(() => {
      const info = this.db.db
        .prepare("UPDATE memories SET status = 'forgotten', updated_at = ? WHERE id = ? AND status != 'forgotten'")
        .run(Date.now(), id);
      this.db.db.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(id);
      return Number(info.changes ?? 0) > 0;
    });
  }

  forgetByQuery(query: string, ctx?: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>): number {
    const matches = this.searchMemories(query, 20, ctx);
    let count = 0;
    for (const mem of matches) {
      if (this.forgetMemory(mem.id)) count++;
    }
    return count;
  }

  forgetEpisode(id: string): boolean {
    return this.db.transaction(() => {
      const info = this.db.db.prepare('UPDATE episodes SET forgotten = 1 WHERE id = ? AND forgotten = 0').run(id);
      this.db.db.prepare('DELETE FROM episodes_fts WHERE episode_id = ?').run(id);
      return Number(info.changes ?? 0) > 0;
    });
  }

  listMemories(filter: { query?: string; kind?: string; personId?: string; audience?: string; includeInactive?: boolean; limit?: number } = {}): MemoryRecord[] {
    if (filter.query?.trim()) {
      return this.searchMemories(filter.query, filter.limit ?? 100);
    }
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (!filter.includeInactive) conditions.push("m.status = 'active'");
    if (filter.kind) {
      conditions.push('m.kind = ?');
      params.push(filter.kind);
    }
    if (filter.personId) {
      conditions.push('m.subject_person_id = ?');
      params.push(filter.personId);
    }
    if (filter.audience) {
      conditions.push('m.audience = ?');
      params.push(filter.audience);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = Math.min(500, Math.max(1, filter.limit ?? 200));
    const rows = this.db.db
      .prepare(
        `SELECT m.*, p.display_name AS person_name
         FROM memories m LEFT JOIN people p ON m.subject_person_id = p.id
         ${where}
         ORDER BY m.pinned DESC, m.updated_at DESC LIMIT ?`,
      )
      .all(...params, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined));
  }

  listEpisodes(filter: { query?: string; conversationKey?: string; limit?: number } = {}): EpisodeRecord[] {
    const limit = Math.min(200, Math.max(1, filter.limit ?? 50));
    const q = filter.query?.trim();
    const convKey = filter.conversationKey?.trim();
    if (q) {
      const fts = buildFtsQuery(q);
      if (fts) {
        try {
          const rows = (convKey
            ? this.db.db.prepare(
                `SELECT e.* FROM episodes_fts f
                 JOIN episodes e ON e.id = f.episode_id
                 WHERE episodes_fts MATCH ? AND e.forgotten = 0 AND e.conversation_key = ?
                 ORDER BY bm25(episodes_fts), e.occurred_at DESC LIMIT ?`,
              ).all(fts, convKey, limit)
            : this.db.db.prepare(
                `SELECT e.* FROM episodes_fts f
                 JOIN episodes e ON e.id = f.episode_id
                 WHERE episodes_fts MATCH ? AND e.forgotten = 0
                 ORDER BY bm25(episodes_fts), e.occurred_at DESC LIMIT ?`,
              ).all(fts, limit)) as Array<Record<string, unknown>>;
          if (rows.length) return rows.map(rowToEpisode);
        } catch {
          // Fall through to LIKE
        }
      }
      const like = `%${q}%`;
      const rows = (convKey
        ? this.db.db.prepare(
            `SELECT * FROM episodes
             WHERE forgotten = 0 AND conversation_key = ? AND (summary LIKE ? OR raw_excerpt LIKE ? OR conversation_label LIKE ?)
             ORDER BY occurred_at DESC LIMIT ?`,
          ).all(convKey, like, like, like, limit)
        : this.db.db.prepare(
            `SELECT * FROM episodes
             WHERE forgotten = 0 AND (summary LIKE ? OR raw_excerpt LIKE ? OR conversation_label LIKE ?)
             ORDER BY occurred_at DESC LIMIT ?`,
          ).all(like, like, like, limit)) as Array<Record<string, unknown>>;
      return rows.map(rowToEpisode);
    }
    const rows = (convKey
      ? this.db.db.prepare('SELECT * FROM episodes WHERE forgotten = 0 AND conversation_key = ? ORDER BY occurred_at DESC LIMIT ?').all(convKey, limit)
      : this.db.db.prepare('SELECT * FROM episodes WHERE forgotten = 0 ORDER BY occurred_at DESC LIMIT ?').all(limit)) as Array<Record<string, unknown>>;
    return rows.map(rowToEpisode);
  }

  searchMemories(
    query: string,
    limit = 20,
    ctx?: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>,
  ): MemoryRecord[] {
    const q = query.trim();
    if (!q) return [];
    const seen = new Map<string, MemoryRecord>();
    const fts = buildFtsQuery(q);
    if (fts) {
      try {
        const rows = this.db.db
          .prepare(
            `SELECT m.*, p.display_name AS person_name
             FROM memories_fts f
             JOIN memories m ON m.id = f.memory_id
             LEFT JOIN people p ON m.subject_person_id = p.id
             WHERE memories_fts MATCH ? AND m.status = 'active'
             ORDER BY bm25(memories_fts), m.pinned DESC, m.updated_at DESC
             LIMIT ?`,
          )
          .all(fts, limit * 3) as Array<Record<string, unknown>>;
        for (const r of rows) {
          const rec = rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined);
          if (!ctx || isVisibleInContext(rec.audience, ctx)) seen.set(rec.id, rec);
        }
      } catch {
        // Fallback below
      }
    }

    if (seen.size < limit) {
      const like = `%${q}%`;
      const rows = this.db.db
        .prepare(
          `SELECT m.*, p.display_name AS person_name
           FROM memories m LEFT JOIN people p ON m.subject_person_id = p.id
           WHERE m.status = 'active' AND (m.content LIKE ? OR m.tags_json LIKE ? OR p.display_name LIKE ?)
           ORDER BY m.pinned DESC, m.updated_at DESC LIMIT ?`,
        )
        .all(like, like, like, limit * 3) as Array<Record<string, unknown>>;
      for (const r of rows) {
        const rec = rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined);
        if (!seen.has(rec.id) && (!ctx || isVisibleInContext(rec.audience, ctx))) seen.set(rec.id, rec);
      }
    }

    return [...seen.values()].slice(0, limit);
  }

  // ── Hybrid Context Recall for Every Turn ──

  recallForTurn(ctx: RecallContext): RecallResult {
    const now = Date.now();
    const maxMemories = Math.max(0, ctx.maxMemories ?? 12);
    const maxEpisodes = Math.max(0, ctx.maxEpisodes ?? 6);
    const maxChars = Math.max(200, ctx.maxChars ?? 2400);
    const people = ctx.speakerPersonIds
      .map((id) => this.getPerson(id))
      .filter((p): p is PersonRecord => !!p);

    // 1. Cross-conversation & recent episodic stream (excluding forgotten)
    const epLimit = maxEpisodes;
    const episodes: EpisodeRecord[] = [];
    if (epLimit > 0) {
      const rawEps = this.db.db
        .prepare('SELECT * FROM episodes WHERE forgotten = 0 ORDER BY occurred_at DESC LIMIT 60')
        .all() as Array<Record<string, unknown>>;
      const visibleEps = rawEps.map(rowToEpisode).filter((ep) => isVisibleInContext(ep.audience, ctx));

      // Prefer other conversations / autonomous life first, then current chat recent episodes
      const crossEps = visibleEps.filter((ep) => ep.conversationKey !== ctx.conversationKey);
      const localEps = visibleEps.filter((ep) => ep.conversationKey === ctx.conversationKey);
      const picked = [...crossEps.slice(0, Math.max(1, epLimit - 1)), ...localEps.slice(0, 2)]
        .toSorted((a, b) => b.occurredAt - a.occurredAt)
        .slice(0, epLimit);
      episodes.push(...picked);
    }

    // 2. Hybrid scored long-term memories
    const candidates = new Map<string, { mem: MemoryRecord; bm25Norm: number }>();

    const fts = buildFtsQuery(ctx.queryText);
    if (fts) {
      try {
        const ftsRows = this.db.db
          .prepare(
            `SELECT m.*, p.display_name AS person_name, bm25(memories_fts) AS rank_score
             FROM memories_fts f
             JOIN memories m ON m.id = f.memory_id
             LEFT JOIN people p ON m.subject_person_id = p.id
             WHERE memories_fts MATCH ? AND m.status = 'active'
             ORDER BY rank_score ASC LIMIT 40`,
          )
          .all(fts) as Array<Record<string, unknown>>;
        if (ftsRows.length) {
          const minRank = Math.min(...ftsRows.map((r) => Number(r.rank_score ?? 0)));
          const maxRank = Math.max(...ftsRows.map((r) => Number(r.rank_score ?? 0)));
          const span = Math.max(0.001, maxRank - minRank);
          for (const r of ftsRows) {
            const rec = rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined);
            if (!isVisibleInContext(rec.audience, ctx)) continue;
            const bm25Norm = 1 - (Number(r.rank_score ?? 0) - minRank) / span;
            candidates.set(rec.id, { mem: rec, bm25Norm });
          }
        }
      } catch {
        // Fallback seamlessly
      }
    }

    // Always consider pinned memories, active promises, and memories tied to current speakers or conversation
    const baselineRows = this.db.db
      .prepare(
        `SELECT m.*, p.display_name AS person_name
         FROM memories m LEFT JOIN people p ON m.subject_person_id = p.id
         WHERE m.status = 'active'
           AND (m.pinned = 1 OR m.kind = 'promise' OR m.conversation_key = ? OR m.updated_at >= ?)
         ORDER BY m.pinned DESC, m.importance DESC, m.updated_at DESC
         LIMIT 60`,
      )
      .all(ctx.conversationKey, now - 7 * 86_400_000) as Array<Record<string, unknown>>;

    for (const r of baselineRows) {
      const rec = rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined);
      if (!isVisibleInContext(rec.audience, ctx)) continue;
      if (!candidates.has(rec.id)) candidates.set(rec.id, { mem: rec, bm25Norm: 0 });
    }

    for (const pid of ctx.speakerPersonIds) {
      const pRows = this.db.db
        .prepare(
          `SELECT m.*, p.display_name AS person_name
           FROM memories m LEFT JOIN people p ON m.subject_person_id = p.id
           WHERE m.status = 'active' AND m.subject_person_id = ?
           ORDER BY m.pinned DESC, m.updated_at DESC LIMIT 20`,
        )
        .all(pid) as Array<Record<string, unknown>>;
      for (const r of pRows) {
        const rec = rowToMemory(r, typeof r.person_name === 'string' ? r.person_name : undefined);
        if (!isVisibleInContext(rec.audience, ctx)) continue;
        if (!candidates.has(rec.id)) candidates.set(rec.id, { mem: rec, bm25Norm: 0 });
      }
    }

    const scored = [...candidates.values()]
      .map(({ mem, bm25Norm }) => {
        const entityMatch =
          (mem.subjectPersonId && ctx.speakerPersonIds.includes(mem.subjectPersonId) ? 0.7 : 0) +
          (mem.conversationKey === ctx.conversationKey ? 0.3 : 0);
        const ageMs = Math.max(0, now - mem.updatedAt);
        const recency = Math.exp((-Math.LN2 * ageMs) / HALF_LIFE_MS);
        const importanceScore = Math.min(1, mem.importance / 5 + (mem.pinned ? 0.5 : 0) + (mem.kind === 'promise' ? 0.25 : 0));
        const score = 0.45 * bm25Norm + 0.25 * entityMatch + 0.15 * recency + 0.15 * importanceScore;
        return { mem, score };
      })
      .toSorted((a, b) => Number(b.mem.pinned) - Number(a.mem.pinned) || b.score - a.score)
      .slice(0, maxMemories)
      .map((x) => x.mem);

    if (scored.length > 0) {
      const bump = this.db.db.prepare('UPDATE memories SET recall_count = recall_count + 1, last_recalled_at = ? WHERE id = ?');
      for (const m of scored) bump.run(now, m.id);
    }

    const formatted = formatRecallProse(people, scored, episodes, maxChars, now);
    return { people, memories: scored, episodes, formatted };
  }

  clearData(options: { knowledge?: boolean; people?: boolean; conversations?: boolean }): {
    memoriesCleared: number;
    episodesCleared: number;
    pendingTurnsCleared: number;
    handoversCleared: number;
    peopleCleared: number;
    groupMembersCleared: number;
  } {
    const out = this.db.transaction(() => {
      let memoriesCleared = 0;
      let episodesCleared = 0;
      let pendingTurnsCleared = 0;
      let handoversCleared = 0;
      let peopleCleared = 0;
      let groupMembersCleared = 0;

      if (options.knowledge) {
        memoriesCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM memories').get() as { c: number }).c ?? 0);
        episodesCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM episodes').get() as { c: number }).c ?? 0);
        pendingTurnsCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM turn_buffer').get() as { c: number }).c ?? 0);
        handoversCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM conversation_handovers').get() as { c: number }).c ?? 0);

        this.db.db.exec(`
          DELETE FROM memories_fts;
          DELETE FROM memories;
          DELETE FROM episodes_fts;
          DELETE FROM episodes;
          DELETE FROM turn_buffer;
          DELETE FROM conversation_handovers;
        `);
      }

      if (options.knowledge || options.conversations) {
        this.db.db.exec('DELETE FROM proactive_messages;');
      }

      if (options.people) {
        peopleCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM people').get() as { c: number }).c ?? 0);
        groupMembersCleared = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM group_members').get() as { c: number }).c ?? 0);
        this.db.db.exec(`
          DELETE FROM group_members;
          DELETE FROM person_identities;
          DELETE FROM people;
        `);
      }

      return {
        memoriesCleared,
        episodesCleared,
        pendingTurnsCleared,
        handoversCleared,
        peopleCleared,
        groupMembersCleared,
      };
    });

    try {
      this.db.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      // Ignore checkpoint error when idle
    }
    return out;
  }

  // ── Proactive Outbound Context Sync ──

  recordProactiveMessage(
    input: Omit<ProactiveMessageRecord, 'id' | 'deliveredToSession' | 'sentAt'> & { sentAt?: number },
  ): ProactiveMessageRecord {
    const id = `pm_${randomUUID().slice(0, 12)}`;
    const sentAt = input.sentAt ?? Date.now();
    const content = input.content.trim().slice(0, 2000);
    this.db.db
      .prepare(
        `INSERT INTO proactive_messages (id, conversation_key, scope, peer_id, source_kind, media_kind, content, delivered_to_session, sent_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      )
      .run(id, input.conversationKey, input.scope, input.peerId, input.sourceKind, input.mediaKind, content, sentAt);
    return {
      id,
      conversationKey: input.conversationKey,
      scope: input.scope,
      peerId: input.peerId,
      sourceKind: input.sourceKind,
      mediaKind: input.mediaKind,
      content,
      deliveredToSession: false,
      sentAt,
    };
  }

  private mapProactiveRows(rows: Record<string, unknown>[]): ProactiveMessageRecord[] {
    return rows.map((r) => ({
      id: String(r.id),
      conversationKey: String(r.conversation_key),
      scope: r.scope === 'group' ? 'group' : 'c2c',
      peerId: String(r.peer_id),
      sourceKind: (r.source_kind === 'cross-chat' || r.source_kind === 'system' ? r.source_kind : 'life') as ProactiveMessageRecord['sourceKind'],
      mediaKind: (['image', 'meme', 'speech', 'file'].includes(String(r.media_kind))
        ? String(r.media_kind)
        : 'text') as ProactiveMessageRecord['mediaKind'],
      content: String(r.content ?? ''),
      deliveredToSession: Boolean(r.delivered_to_session),
      sentAt: Number(r.sent_at ?? 0),
    }));
  }

  listPendingProactiveMessages(conversationKey: string, limit = 8): ProactiveMessageRecord[] {
    const capped = Math.max(1, Math.min(20, Math.floor(limit)));
    const rows = this.db.db
      .prepare(
        `SELECT * FROM proactive_messages
         WHERE conversation_key = ? AND delivered_to_session = 0
         ORDER BY sent_at DESC
         LIMIT ?`,
      )
      .all(conversationKey, capped) as Record<string, unknown>[];
    return this.mapProactiveRows(rows).reverse();
  }

  listRecentProactiveMessages(conversationKey: string, limit = 8): ProactiveMessageRecord[] {
    const capped = Math.max(1, Math.min(20, Math.floor(limit)));
    const rows = this.db.db
      .prepare(
        `SELECT * FROM proactive_messages
         WHERE conversation_key = ?
         ORDER BY sent_at DESC
         LIMIT ?`,
      )
      .all(conversationKey, capped) as Record<string, unknown>[];
    return this.mapProactiveRows(rows).reverse();
  }

  markProactiveMessagesDelivered(ids: readonly string[]): number {
    if (!ids.length) return 0;
    return this.db.transaction(() => {
      const stmt = this.db.db.prepare('UPDATE proactive_messages SET delivered_to_session = 1 WHERE id = ? AND delivered_to_session = 0');
      let updated = 0;
      for (const id of ids) {
        const res = stmt.run(id);
        updated += Number(res.changes ?? 0);
      }
      return updated;
    });
  }

  stats(): { peopleCount: number; memoryCount: number; episodeCount: number; pendingTurns: number; handoverCount: number } {
    const peopleCount = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM people').get() as { c: number }).c ?? 0);
    const memoryCount = Number((this.db.db.prepare("SELECT COUNT(*) AS c FROM memories WHERE status = 'active'").get() as { c: number }).c ?? 0);
    const episodeCount = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM episodes WHERE forgotten = 0').get() as { c: number }).c ?? 0);
    const pendingTurns = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM turn_buffer WHERE distilled = 0').get() as { c: number }).c ?? 0);
    const handoverCount = Number((this.db.db.prepare('SELECT COUNT(*) AS c FROM conversation_handovers').get() as { c: number }).c ?? 0);
    return { peopleCount, memoryCount, episodeCount, pendingTurns, handoverCount };
  }
}

function formatRecallProse(
  people: PersonRecord[],
  memories: MemoryRecord[],
  episodes: EpisodeRecord[],
  maxChars: number,
  now: number,
): string {
  if (maxChars <= 0) return '';
  const blocks: string[] = [];

  if (people.length > 0) {
    const lines = people.map((p) => {
      const details = [
        p.relationship ? `关系：${p.relationship}` : '',
        p.impression ? `印象：${p.impression}` : '',
        p.commStyle ? `相处方式：${p.commStyle}` : '',
      ].filter(Boolean);
      return details.length ? `- ${p.displayName}（${details.join('；')}）` : `- ${p.displayName}`;
    });
    blocks.push(`眼前在聊的人：\n${lines.join('\n')}`);
  }

  if (memories.length > 0) {
    const kindTag: Record<MemoryKind, string> = {
      fact: '记得',
      preference: '偏好',
      promise: '约定',
      experience: '经历',
      self_note: '随记',
    };
    const lines = memories.map((m) => {
      const who = m.subjectPersonName ? `[${m.subjectPersonName}] ` : '';
      return `- (${kindTag[m.kind]}) ${who}${m.content}`;
    });
    blocks.push(`脑海里记得的事：\n${lines.join('\n')}`);
  }

  if (episodes.length > 0) {
    const lines = episodes.map((ep) => `- ${relativeTimeLabel(ep.occurredAt, now)} · ${ep.summary}`);
    blocks.push(`最近别的聊天和自己的动态：\n${lines.join('\n')}`);
  }

  let out = '';
  for (const block of blocks) {
    const candidate = out ? `${out}\n\n${block}` : block;
    if (candidate.length <= maxChars) {
      out = candidate;
    } else if (!out) {
      out = block.slice(0, maxChars);
      break;
    } else {
      const room = maxChars - out.length - 2;
      if (room > 40) out += `\n\n${block.slice(0, room)}`;
      break;
    }
  }
  return out;
}

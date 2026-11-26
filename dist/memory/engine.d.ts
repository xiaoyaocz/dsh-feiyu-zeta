import type { ChatScope } from '../types.ts';
import { CompanionMemoryDb } from './db.ts';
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
export declare function isVisibleInContext(audience: string, ctx: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>): boolean;
export declare class MemoryEngine {
    readonly db: CompanionMemoryDb;
    constructor(dbPath: string);
    close(): void;
    exportSnapshot(destPath: string): void;
    observePerson(input: {
        appId: string;
        scope: ChatScope;
        openId: string;
        rawName?: string;
        seenAt?: number;
    }): PersonRecord;
    getPerson(personId: string): PersonRecord | undefined;
    findPersonByOpenId(appId: string, scope: ChatScope, openId: string): PersonRecord | undefined;
    observeGroupMember(input: {
        appId: string;
        groupOpenId: string;
        memberOpenId: string;
        personId?: string;
        displayName?: string;
        seenAt?: number;
    }): void;
    listGroupMembers(appId?: string, groupOpenId?: string): GroupMemberRecord[];
    listPeople(query?: string): PersonRecord[];
    updatePerson(personId: string, patch: Partial<Pick<PersonRecord, 'displayName' | 'aliases' | 'relationship' | 'impression' | 'commStyle' | 'notes'>>): PersonRecord;
    /**
     * Link/merge `sourcePersonId` into `targetPersonId` (e.g. unifying a friend's group openid and C2C openid).
     */
    linkPeople(targetPersonId: string, sourcePersonId: string): PersonRecord;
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
    }): EpisodeRecord;
    getPendingTurns(conversationKey?: string, limit?: number): TurnBufferItem[];
    pendingConversationKeys(): string[];
    getRecentTurns(conversationKey: string, limit?: number): TurnBufferItem[];
    getConversationActivity(conversationKey: string, sinceMs?: number): {
        turnCount: number;
        firstTurnAt?: number;
        lastTurnAt?: number;
    };
    saveHandover(input: Omit<ConversationHandoverRecord, 'updatedAt'> & {
        updatedAt?: number;
    }): ConversationHandoverRecord;
    getHandover(conversationKey: string): ConversationHandoverRecord | undefined;
    listHandovers(limit?: number): ConversationHandoverRecord[];
    deleteHandover(conversationKey: string): boolean;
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
    }): EpisodeRecord;
    markTurnsDistilled(conversationKey: string, turnIds: string[], episodeSummary?: string, topics?: string[], mood?: string): string | undefined;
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
    }): MemoryRecord;
    getMemory(id: string): MemoryRecord | undefined;
    updateMemory(id: string, patch: {
        content?: string;
        kind?: MemoryKind;
        audience?: string;
        tags?: string[];
        importance?: number;
        pinned?: boolean;
        subjectPersonId?: string | null;
    }): MemoryRecord;
    forgetMemory(id: string): boolean;
    forgetByQuery(query: string, ctx?: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>): number;
    forgetEpisode(id: string): boolean;
    listMemories(filter?: {
        query?: string;
        kind?: string;
        personId?: string;
        audience?: string;
        includeInactive?: boolean;
        limit?: number;
    }): MemoryRecord[];
    listEpisodes(filter?: {
        query?: string;
        conversationKey?: string;
        limit?: number;
    }): EpisodeRecord[];
    searchMemories(query: string, limit?: number, ctx?: Pick<RecallContext, 'scope' | 'peerId' | 'speakerPersonIds' | 'sharePrivateAcrossChats'>): MemoryRecord[];
    recallForTurn(ctx: RecallContext): RecallResult;
    clearData(options: {
        knowledge?: boolean;
        people?: boolean;
        conversations?: boolean;
    }): {
        memoriesCleared: number;
        episodesCleared: number;
        pendingTurnsCleared: number;
        handoversCleared: number;
        peopleCleared: number;
        groupMembersCleared: number;
    };
    recordProactiveMessage(input: Omit<ProactiveMessageRecord, 'id' | 'deliveredToSession' | 'sentAt'> & {
        sentAt?: number;
    }): ProactiveMessageRecord;
    private mapProactiveRows;
    listPendingProactiveMessages(conversationKey: string, limit?: number): ProactiveMessageRecord[];
    listRecentProactiveMessages(conversationKey: string, limit?: number): ProactiveMessageRecord[];
    markProactiveMessagesDelivered(ids: readonly string[]): number;
    stats(): {
        peopleCount: number;
        memoryCount: number;
        episodeCount: number;
        pendingTurns: number;
        handoverCount: number;
    };
}
//# sourceMappingURL=engine.d.ts.map
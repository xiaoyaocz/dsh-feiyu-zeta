export interface GroupHistoryItem {
    msgId: string;
    senderId: string;
    senderName: string;
    content: string;
    timestamp: number;
    mentionedBot: boolean;
    isBot?: boolean;
    refIdx?: string;
}
export declare class GroupHistoryStore {
    private readonly limit;
    private readonly items;
    constructor(limit?: number);
    push(groupId: string, item: GroupHistoryItem): void;
    recent(groupId: string, count?: number): GroupHistoryItem[];
    isReplyToBot(groupId: string, opts: {
        refMsgId?: string;
        refMsgIdx?: string;
        quotedText?: string;
    }): boolean;
    format(groupId: string, excludeMsgIds?: Set<string>, limit?: number): string;
    clear(groupId?: string): void;
}
//# sourceMappingURL=history-store.d.ts.map
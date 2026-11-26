export interface GroupHistoryItem {
  msgId: string;
  senderId: string;
  senderName: string;
  content: string;
  timestamp: number;
  mentionedBot: boolean;
  isBot?: boolean;
}

export class GroupHistoryStore {
  private readonly items = new Map<string, GroupHistoryItem[]>();

  constructor(private readonly limit = 12) {}

  push(groupId: string, item: GroupHistoryItem): void {
    const cap = Math.max(1, this.limit);
    const list = this.items.get(groupId) ?? [];
    if (item.msgId && list.some((entry) => entry.msgId === item.msgId)) {
      return;
    }
    list.push(item);
    while (list.length > cap) list.shift();
    this.items.set(groupId, list);
  }

  recent(groupId: string, count?: number): GroupHistoryItem[] {
    const list = this.items.get(groupId) ?? [];
    if (!count || count >= list.length) return [...list];
    return list.slice(list.length - count);
  }

  format(groupId: string, excludeMsgIds?: Set<string>, limit = 8): string {
    const recent = this.recent(groupId, limit + 4)
      .filter((entry) => !excludeMsgIds?.has(entry.msgId))
      .slice(-limit);
    if (!recent.length) return '';
    return recent
      .map((entry) => {
        const who = entry.isBot ? `${entry.senderName}(我)` : entry.senderName;
        return `- ${who}: ${entry.content}`;
      })
      .join('\n');
  }

  clear(groupId?: string): void {
    if (groupId) this.items.delete(groupId);
    else this.items.clear();
  }
}

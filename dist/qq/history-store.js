export class GroupHistoryStore {
    limit;
    items = new Map();
    constructor(limit = 12) {
        this.limit = limit;
    }
    push(groupId, item) {
        const cap = Math.max(1, this.limit);
        const list = this.items.get(groupId) ?? [];
        if (item.msgId && list.some((entry) => entry.msgId === item.msgId)) {
            return;
        }
        list.push(item);
        while (list.length > cap)
            list.shift();
        this.items.set(groupId, list);
    }
    recent(groupId, count) {
        const list = this.items.get(groupId) ?? [];
        if (!count || count >= list.length)
            return [...list];
        return list.slice(list.length - count);
    }
    format(groupId, excludeMsgIds, limit = 8) {
        const recent = this.recent(groupId, limit + 4)
            .filter((entry) => !excludeMsgIds?.has(entry.msgId))
            .slice(-limit);
        if (!recent.length)
            return '';
        return recent
            .map((entry) => {
            const who = entry.isBot ? `${entry.senderName}(我)` : entry.senderName;
            return `- ${who}: ${entry.content}`;
        })
            .join('\n');
    }
    clear(groupId) {
        if (groupId)
            this.items.delete(groupId);
        else
            this.items.clear();
    }
}
//# sourceMappingURL=history-store.js.map
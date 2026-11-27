function normalizeMatchText(text) {
    return (text ?? '').trim().replace(/\s+/g, ' ');
}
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
    isReplyToBot(groupId, opts) {
        const list = this.items.get(groupId);
        if (!list?.length)
            return false;
        const quoted = normalizeMatchText(opts.quotedText);
        for (let i = list.length - 1; i >= 0; i -= 1) {
            const entry = list[i];
            if (!entry.isBot)
                continue;
            if (opts.refMsgId && entry.msgId === opts.refMsgId)
                return true;
            if (opts.refMsgIdx && entry.refIdx && entry.refIdx === opts.refMsgIdx)
                return true;
            if (quoted.length >= 4) {
                const content = normalizeMatchText(entry.content);
                if (content.length >= 4 && (content.includes(quoted) || quoted.includes(content))) {
                    return true;
                }
            }
        }
        return false;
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
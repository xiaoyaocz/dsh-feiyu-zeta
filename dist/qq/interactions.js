import { randomUUID } from 'node:crypto';
const BUTTON_PREFIX = 'zeta:';
export function encodeActionData(kind, token, extra) {
    return `${BUTTON_PREFIX}${kind}:${token}:${extra}`;
}
export function decodeActionData(data) {
    if (!data.startsWith(BUTTON_PREFIX))
        return undefined;
    const parts = data.slice(BUTTON_PREFIX.length).split(':');
    const kind = parts[0];
    const token = parts[1];
    if ((kind !== 'q' && kind !== 'a') || !token)
        return undefined;
    return { kind, token, extra: parts.slice(2).join(':') };
}
export class QuestionChannel {
    sendKeyboard;
    timeoutMs;
    logger;
    pending = new Map();
    constructor(sendKeyboard, timeoutMs, logger) {
        this.sendKeyboard = sendKeyboard;
        this.timeoutMs = timeoutMs;
        this.logger = logger;
    }
    async ask(target, senderId, questions, signal) {
        if (!questions.length)
            return { answers: {} };
        const token = randomUUID().slice(0, 8);
        const answers = new Map();
        return new Promise((resolve) => {
            const cleanup = () => {
                const entry = this.pending.get(token);
                if (entry) {
                    clearTimeout(entry.timer);
                    this.pending.delete(token);
                }
            };
            const timer = setTimeout(() => {
                cleanup();
                resolve({
                    answers: Object.fromEntries([...answers.entries()].map(([k, v]) => [k, [...v]])),
                    timedOut: true,
                });
            }, Math.max(5000, this.timeoutMs));
            this.pending.set(token, {
                token,
                scope: target.scope,
                peerId: target.targetId,
                senderId,
                questions,
                answers,
                timer,
                resolve: (out) => {
                    cleanup();
                    resolve(out);
                },
            });
            if (signal) {
                signal.addEventListener('abort', () => {
                    if (!this.pending.has(token))
                        return;
                    cleanup();
                    resolve({ answers: {}, cancelled: true });
                }, { once: true });
            }
            const first = questions[0];
            const rows = first.options.slice(0, 5).map((opt, idx) => ({
                buttons: [
                    {
                        id: `${token}_${idx}`,
                        render_data: {
                            label: opt.label.slice(0, 20),
                            visited_label: opt.label.slice(0, 20),
                            style: 1,
                        },
                        action: {
                            type: 1,
                            permission: { type: 2 },
                            data: encodeActionData('q', token, `0:${idx}`),
                        },
                    },
                ],
            }));
            void this.sendKeyboard(target, first.question, { content: { rows } }).catch((err) => {
                this.logger?.warn(`[qq/interactions] 发送提问按钮失败: ${err instanceof Error ? err.message : String(err)}`);
            });
        });
    }
    handleInteraction(event) {
        const raw = event.data?.resolved?.button_data || '';
        const parsed = decodeActionData(raw);
        if (!parsed || parsed.kind !== 'q')
            return false;
        const entry = this.pending.get(parsed.token);
        if (!entry)
            return false;
        const [qIdxStr, optIdxStr] = parsed.extra.split(':');
        const qIdx = Number(qIdxStr);
        const optIdx = Number(optIdxStr);
        const q = entry.questions[qIdx];
        const opt = q?.options[optIdx];
        if (!q || !opt)
            return true;
        const chosen = entry.answers.get(q.id) ?? new Set();
        chosen.add(opt.value || opt.label);
        entry.answers.set(q.id, chosen);
        entry.resolve({
            answers: Object.fromEntries([...entry.answers.entries()].map(([k, v]) => [k, [...v]])),
        });
        return true;
    }
    cancelPending(sessionKey) {
        for (const [token, entry] of this.pending) {
            if (sessionKey.endsWith(`:${entry.scope}:${entry.peerId}`)) {
                clearTimeout(entry.timer);
                this.pending.delete(token);
                entry.resolve({ answers: {}, cancelled: true });
            }
        }
    }
    dispose() {
        for (const entry of this.pending.values()) {
            clearTimeout(entry.timer);
            entry.resolve({ answers: {}, cancelled: true });
        }
        this.pending.clear();
    }
}
export class ApprovalChannel {
    sendKeyboard;
    timeoutMs;
    canApprove;
    logger;
    pending = new Map();
    constructor(sendKeyboard, timeoutMs, canApprove, logger) {
        this.sendKeyboard = sendKeyboard;
        this.timeoutMs = timeoutMs;
        this.canApprove = canApprove;
        this.logger = logger;
    }
    async requestApproval(target, senderId, description, signal) {
        const token = randomUUID().slice(0, 8);
        return new Promise((resolve) => {
            const cleanup = () => {
                const entry = this.pending.get(token);
                if (entry) {
                    clearTimeout(entry.timer);
                    this.pending.delete(token);
                }
            };
            const timer = setTimeout(() => {
                cleanup();
                resolve({ approved: false, reason: '审批超时未确认' });
            }, Math.max(5000, this.timeoutMs));
            this.pending.set(token, {
                token,
                scope: target.scope,
                peerId: target.targetId,
                senderId,
                timer,
                resolve: (res) => {
                    cleanup();
                    resolve(res);
                },
            });
            if (signal) {
                signal.addEventListener('abort', () => {
                    if (!this.pending.has(token))
                        return;
                    cleanup();
                    resolve({ approved: false, reason: '请求已取消' });
                }, { once: true });
            }
            const keyboard = {
                content: {
                    rows: [
                        {
                            buttons: [
                                {
                                    id: `${token}_ok`,
                                    render_data: { label: '允许', visited_label: '已允许', style: 1 },
                                    action: { type: 1, permission: { type: 2 }, data: encodeActionData('a', token, 'allow') },
                                },
                                {
                                    id: `${token}_no`,
                                    render_data: { label: '拒绝', visited_label: '已拒绝', style: 0 },
                                    action: { type: 1, permission: { type: 2 }, data: encodeActionData('a', token, 'deny') },
                                },
                            ],
                        },
                    ],
                },
            };
            void this.sendKeyboard(target, `需要确认操作：\n${description}`, keyboard).catch((err) => {
                this.logger?.warn(`[qq/interactions] 发送审批按钮失败: ${err instanceof Error ? err.message : String(err)}`);
            });
        });
    }
    handleInteraction(event, operatorOpenId) {
        const raw = event.data?.resolved?.button_data || '';
        const parsed = decodeActionData(raw);
        if (!parsed || parsed.kind !== 'a')
            return false;
        const entry = this.pending.get(parsed.token);
        if (!entry)
            return false;
        if (!this.canApprove(operatorOpenId))
            return true;
        entry.resolve({
            approved: parsed.extra === 'allow',
            reason: parsed.extra === 'allow' ? undefined : '管理员拒绝',
        });
        return true;
    }
    cancelPending(sessionKey) {
        for (const [token, entry] of this.pending) {
            if (sessionKey.endsWith(`:${entry.scope}:${entry.peerId}`)) {
                clearTimeout(entry.timer);
                this.pending.delete(token);
                entry.resolve({ approved: false, reason: '会话已停止' });
            }
        }
    }
    dispose() {
        for (const entry of this.pending.values()) {
            clearTimeout(entry.timer);
            entry.resolve({ approved: false, reason: '已关闭' });
        }
        this.pending.clear();
    }
}
//# sourceMappingURL=interactions.js.map
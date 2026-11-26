import { randomUUID } from 'node:crypto';
import type { InlineKeyboard, InteractionEvent } from '@tencent-connect/qqbot-nodejs';
import type { Logger, ReplyTarget } from '../types.ts';

const BUTTON_PREFIX = 'zeta:';

export interface AskQuestionItem {
  id: string;
  question: string;
  options: Array<{ label: string; value?: string; description?: string }>;
  allowMultiple?: boolean;
}

export interface PendingInteractionResult {
  answers: Record<string, string[]>;
  timedOut?: boolean;
  cancelled?: boolean;
}

export interface ApprovalOutcome {
  approved: boolean;
  reason?: string;
}

interface PendingQuestion {
  token: string;
  scope: 'c2c' | 'group';
  peerId: string;
  senderId: string;
  questions: AskQuestionItem[];
  answers: Map<string, Set<string>>;
  timer: ReturnType<typeof setTimeout>;
  resolve: (result: PendingInteractionResult) => void;
}

interface PendingApproval {
  token: string;
  scope: 'c2c' | 'group';
  peerId: string;
  senderId: string;
  timer: ReturnType<typeof setTimeout>;
  resolve: (result: ApprovalOutcome) => void;
}

export function encodeActionData(kind: 'q' | 'a', token: string, extra: string): string {
  return `${BUTTON_PREFIX}${kind}:${token}:${extra}`;
}

export function decodeActionData(data: string): { kind: 'q' | 'a'; token: string; extra: string } | undefined {
  if (!data.startsWith(BUTTON_PREFIX)) return undefined;
  const parts = data.slice(BUTTON_PREFIX.length).split(':');
  const kind = parts[0];
  const token = parts[1];
  if ((kind !== 'q' && kind !== 'a') || !token) return undefined;
  return { kind, token, extra: parts.slice(2).join(':') };
}

export class QuestionChannel {
  private readonly pending = new Map<string, PendingQuestion>();

  constructor(
    private readonly sendKeyboard: (target: ReplyTarget, text: string, keyboard: InlineKeyboard) => Promise<void>,
    private readonly timeoutMs: number,
    private readonly logger?: Logger,
  ) {}

  async ask(
    target: ReplyTarget,
    senderId: string,
    questions: AskQuestionItem[],
    signal?: AbortSignal,
  ): Promise<PendingInteractionResult> {
    if (!questions.length) return { answers: {} };
    const token = randomUUID().slice(0, 8);
    const answers = new Map<string, Set<string>>();

    return new Promise<PendingInteractionResult>((resolve) => {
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
        signal.addEventListener(
          'abort',
          () => {
            if (!this.pending.has(token)) return;
            cleanup();
            resolve({ answers: {}, cancelled: true });
          },
          { once: true },
        );
      }

      const first = questions[0]!;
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

  handleInteraction(event: InteractionEvent): boolean {
    const raw = event.data?.resolved?.button_data || '';
    const parsed = decodeActionData(raw);
    if (!parsed || parsed.kind !== 'q') return false;
    const entry = this.pending.get(parsed.token);
    if (!entry) return false;

    const [qIdxStr, optIdxStr] = parsed.extra.split(':');
    const qIdx = Number(qIdxStr);
    const optIdx = Number(optIdxStr);
    const q = entry.questions[qIdx];
    const opt = q?.options[optIdx];
    if (!q || !opt) return true;

    const chosen = entry.answers.get(q.id) ?? new Set<string>();
    chosen.add(opt.value || opt.label);
    entry.answers.set(q.id, chosen);
    entry.resolve({
      answers: Object.fromEntries([...entry.answers.entries()].map(([k, v]) => [k, [...v]])),
    });
    return true;
  }

  cancelPending(sessionKey: string): void {
    for (const [token, entry] of this.pending) {
      if (sessionKey.endsWith(`:${entry.scope}:${entry.peerId}`)) {
        clearTimeout(entry.timer);
        this.pending.delete(token);
        entry.resolve({ answers: {}, cancelled: true });
      }
    }
  }

  dispose(): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ answers: {}, cancelled: true });
    }
    this.pending.clear();
  }
}

export class ApprovalChannel {
  private readonly pending = new Map<string, PendingApproval>();

  constructor(
    private readonly sendKeyboard: (target: ReplyTarget, text: string, keyboard: InlineKeyboard) => Promise<void>,
    private readonly timeoutMs: number,
    private readonly canApprove: (senderId?: string) => boolean,
    private readonly logger?: Logger,
  ) {}

  async requestApproval(
    target: ReplyTarget,
    senderId: string,
    description: string,
    signal?: AbortSignal,
  ): Promise<ApprovalOutcome> {
    const token = randomUUID().slice(0, 8);
    return new Promise<ApprovalOutcome>((resolve) => {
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
        signal.addEventListener(
          'abort',
          () => {
            if (!this.pending.has(token)) return;
            cleanup();
            resolve({ approved: false, reason: '请求已取消' });
          },
          { once: true },
        );
      }

      const keyboard: InlineKeyboard = {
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

  handleInteraction(event: InteractionEvent, operatorOpenId?: string): boolean {
    const raw = event.data?.resolved?.button_data || '';
    const parsed = decodeActionData(raw);
    if (!parsed || parsed.kind !== 'a') return false;
    const entry = this.pending.get(parsed.token);
    if (!entry) return false;
    if (!this.canApprove(operatorOpenId)) return true;

    entry.resolve({
      approved: parsed.extra === 'allow',
      reason: parsed.extra === 'allow' ? undefined : '管理员拒绝',
    });
    return true;
  }

  cancelPending(sessionKey: string): void {
    for (const [token, entry] of this.pending) {
      if (sessionKey.endsWith(`:${entry.scope}:${entry.peerId}`)) {
        clearTimeout(entry.timer);
        this.pending.delete(token);
        entry.resolve({ approved: false, reason: '会话已停止' });
      }
    }
  }

  dispose(): void {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.resolve({ approved: false, reason: '已关闭' });
    }
    this.pending.clear();
  }
}

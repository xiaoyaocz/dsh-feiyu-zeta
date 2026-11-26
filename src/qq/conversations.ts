import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';

export function registerConversationTools(runtime: CompanionRuntime, getManager: () => SessionManager | undefined): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'qq_conversations',
    description: '自动列出全部聊过天的 QQ 私聊好友、群聊以及群内成员（group:<群ID>@<成员ID>，可在群里 @ 指定人）。',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: '可选：过滤包含关键字的会话或群成员名称' },
      },
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { target?: string }, exec: { agent: unknown }) => {
      const list = runtime.contactTargets(exec.agent);
      const q = args.target?.trim().toLowerCase();
      return {
        conversations: q
          ? list.filter(
              (item) =>
                item.target.toLowerCase().includes(q) ||
                (item.alias || item.title || '').toLowerCase().includes(q) ||
                item.members?.some((m) => m.displayName.toLowerCase().includes(q) || m.target.toLowerCase().includes(q)),
            )
          : list,
      };
    },
  });

  tools.register({
    name: 'qq_read_chat',
    description: '读取指定 QQ 私聊或群聊最近的记忆片段与对话摘录（用于回忆他人在其它聊天说过什么）。',
    parameters: {
      type: 'object',
      properties: {
        target: { type: 'string', description: '目标会话 (c2c:<openid> 或 group:<openid>)' },
        limit: { type: 'number', description: '返回条数，默认 8' },
      },
      required: ['target'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { target: string; limit?: number }, exec: { agent: unknown }) => {
      const readable = runtime.readableConversation(exec.agent, args.target);
      const limit = Math.max(1, Math.min(20, Math.floor(args.limit ?? 8)));
      const episodes = runtime.memory.listEpisodes({ conversationKey: readable.key, limit });
      const recentProactive = runtime.memory.listRecentProactiveMessages(readable.key, limit);
      const manager = getManager();
      const markdown = readable.sessionId && manager ? manager.exportMarkdown(readable.scope, readable.peerId) : '';
      return {
        target: readable.target,
        title: readable.alias || readable.title,
        episodes,
        ...(recentProactive.length ? { recentProactive } : {}),
        recentSessionExcerpt: markdown ? markdown.slice(-4000) : undefined,
      };
    },
  });

  tools.register({
    name: 'qq_send',
    description: '主动向指定 QQ 私聊或群聊发送文字消息（支持在群里通过 target="group:<群ID>@<成员ID>" 或 mentionOpenId @ 指定成员；平时直接回复当前聊天即可）。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要发送的文字内容（1-4500字）' },
        target: { type: 'string', description: '目标会话：私聊 c2c:<openid>、群聊 group:<groupOpenId>，或在群里 @ 指定成员 group:<groupOpenId>@<memberOpenId>' },
        mentionOpenId: { type: 'string', description: '可选：发往群聊时要 @ 的群成员 member_openid（效果同 target 写 group:<群ID>@<成员ID>）' },
      },
      required: ['text'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { text: string; target?: string; mentionOpenId?: string }, exec: { agent: unknown; signal: AbortSignal }) => {
      return runtime.sendText(exec.agent, args.text, args.target, exec.signal, { mentionOpenId: args.mentionOpenId });
    },
  });
}

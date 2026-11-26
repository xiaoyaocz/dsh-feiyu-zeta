import type { Context } from '@deepseek-ai/cordis';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { MemoryEngine, MemoryKind } from './engine.ts';

export interface MemoryToolRuntime {
  readonly ctx: Context;
  readonly engine: MemoryEngine;
  requireWritable(): void;
  assertMemoryEnabled(): void;
  recallScopeFor(agent: unknown): {
    scope: 'c2c' | 'group' | 'life';
    peerId: string;
    conversationKey: string;
    speakerPersonIds: string[];
    sharePrivateAcrossChats: boolean;
  };
}

interface ToolsRegistryLike {
  register(definition: unknown): unknown;
}

function registerJsonTool<TArgs>(
  ctx: Context,
  def: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    execute: (args: TArgs, exec: { agent: unknown; signal: AbortSignal }) => unknown | Promise<unknown>;
  },
): void {
  const tools = ctx.get('tools') as ToolsRegistryLike;
  tools.register({
    ...def,
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [
        { type: 'text', text: JSON.stringify(value) },
      ],
    },
  });
}

export function registerMemoryTools(runtime: MemoryToolRuntime): void {
  const { ctx, engine } = runtime;

  registerJsonTool<{ query: string; limit?: number }>(ctx, {
    name: 'memory_recall',
    description: '按关键词回忆长期记忆、人物关系或跨对话的近期经历（支持中文）。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 200 },
        limit: { type: 'integer', minimum: 1, maximum: 20 },
      },
      required: ['query'],
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.assertMemoryEnabled();
      const scopeCtx = runtime.recallScopeFor(exec.agent);
      const limit = args.limit ?? 10;
      const memories = engine.searchMemories(args.query, limit, scopeCtx);
      const people = engine.listPeople(args.query).slice(0, 5).map((p) => ({
        id: p.id,
        displayName: p.displayName,
        relationship: p.relationship,
        impression: p.impression,
        commStyle: p.commStyle,
      }));
      const episodes = engine
        .listEpisodes({ query: args.query, limit: 10 })
        .filter((ep) =>
          scopeCtx.scope === 'life' ||
          ep.audience === 'shared' ||
          (ep.audience.startsWith('group:') && (scopeCtx.scope === 'c2c' || ep.peerId === scopeCtx.peerId)) ||
          (ep.audience.startsWith('person:') && (scopeCtx.speakerPersonIds.includes(ep.audience.slice(7)) || (scopeCtx.sharePrivateAcrossChats && scopeCtx.scope === 'c2c'))),
        )
        .slice(0, 5);
      return { memories, people, episodes };
    },
  });

  registerJsonTool<{
    content: string;
    kind?: MemoryKind;
    person_id?: string;
    shared?: boolean;
    importance?: number;
    pinned?: boolean;
    tags?: string[];
    replaces_id?: string;
  }>(ctx, {
    name: 'memory_remember',
    description: '记住一件值得长期留心或跨对话延续的事（事实、偏好、约定、经历或随记）。',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', minLength: 1, maxLength: 1000 },
        kind: { type: 'string', enum: ['fact', 'preference', 'promise', 'experience', 'self_note'] },
        person_id: { type: 'string', maxLength: 80 },
        shared: { type: 'boolean', description: '设为 true 表示可在所有聊天共享的公开常识/约定；私密事留空或 false' },
        importance: { type: 'integer', minimum: 1, maximum: 5 },
        pinned: { type: 'boolean' },
        tags: { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 8 },
        replaces_id: { type: 'string', maxLength: 80 },
      },
      required: ['content'],
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.requireWritable();
      runtime.assertMemoryEnabled();
      const scopeCtx = runtime.recallScopeFor(exec.agent);
      const subjectPersonId = args.person_id || scopeCtx.speakerPersonIds[0];
      const audience = args.shared
        ? 'shared'
        : scopeCtx.scope === 'life'
          ? 'self'
          : scopeCtx.scope === 'group'
            ? `group:${scopeCtx.peerId}`
            : subjectPersonId
              ? `person:${subjectPersonId}`
              : 'shared';

      return engine.addMemory({
        kind: args.kind ?? 'fact',
        content: args.content,
        subjectPersonId,
        conversationKey: scopeCtx.conversationKey,
        audience,
        tags: args.tags,
        importance: args.importance,
        pinned: args.pinned,
        supersedesId: args.replaces_id,
      });
    },
  });

  registerJsonTool<{ id?: string; query?: string }>(ctx, {
    name: 'memory_forget',
    description: '忘掉某条过时或对方要求删除的记忆（按 id 或关键词匹配）。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', maxLength: 80 },
        query: { type: 'string', minLength: 1, maxLength: 200 },
      },
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.requireWritable();
      runtime.assertMemoryEnabled();
      if (args.id) return { removed: engine.forgetMemory(args.id) ? 1 : 0 };
      if (args.query) {
        const scopeCtx = runtime.recallScopeFor(exec.agent);
        return { removed: engine.forgetByQuery(args.query, scopeCtx) };
      }
      throw new Error('请提供记忆 id 或关键词 query');
    },
  });

  registerJsonTool<{
    person_id?: string;
    display_name?: string;
    relationship?: string;
    impression?: string;
    comm_style?: string;
  }>(ctx, {
    name: 'person_update',
    description: '更新对某个人的称呼、关系、印象或相处方式。',
    parameters: {
      type: 'object',
      properties: {
        person_id: { type: 'string', maxLength: 80 },
        display_name: { type: 'string', minLength: 1, maxLength: 80 },
        relationship: { type: 'string', maxLength: 300 },
        impression: { type: 'string', maxLength: 800 },
        comm_style: { type: 'string', maxLength: 400 },
      },
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.requireWritable();
      const scopeCtx = runtime.recallScopeFor(exec.agent);
      const targetId = args.person_id || scopeCtx.speakerPersonIds[0];
      if (!targetId) throw new Error('当前场景未指定具体人物');
      return engine.updatePerson(targetId, {
        ...(args.display_name !== undefined ? { displayName: args.display_name } : {}),
        ...(args.relationship !== undefined ? { relationship: args.relationship } : {}),
        ...(args.impression !== undefined ? { impression: args.impression } : {}),
        ...(args.comm_style !== undefined ? { commStyle: args.comm_style } : {}),
      });
    },
  });
}

import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';

interface ToolsRegistryLike {
  register(definition: unknown): unknown;
}

function registerTool<TArgs>(
  runtime: CompanionRuntime,
  def: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    execute: (args: TArgs, exec: { agent: unknown; signal: AbortSignal }) => unknown | Promise<unknown>;
  },
): void {
  const tools = runtime.ctx.get('tools') as ToolsRegistryLike;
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

export function registerIdentityTools(runtime: CompanionRuntime): void {
  registerTool<Record<string, never>>(runtime, {
    name: 'identity_get',
    description: '查看自己当前的名字、人设、说话风格、习惯、心情、关注点与修订版本。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    execute: (_args, exec) => {
      exec.signal.throwIfAborted();
      if (!runtime.isIdentityActor(exec.agent)) throw new Error('当前会话无法读取身份设定');
      return runtime.state.identity;
    },
  });

  registerTool<{
    expected_revision: number;
    reason: string;
    name?: string;
    persona?: string;
    speakingStyle?: string;
    habits?: string[];
    mood?: string;
    currentFocus?: string;
  }>(runtime, {
    name: 'identity_update',
    description: '随着相处自然微调自己的名字、人设、说话风格或长期习惯。修改前先用 identity_get 读取 expected_revision，并发冲突时需重读后再改。',
    parameters: {
      type: 'object',
      properties: {
        expected_revision: { type: 'integer', minimum: 0 },
        reason: { type: 'string', minLength: 1, maxLength: 500 },
        name: { type: 'string', minLength: 1, maxLength: 80 },
        persona: { type: 'string', minLength: 1, maxLength: 16000 },
        speakingStyle: { type: 'string', minLength: 1, maxLength: 4000 },
        habits: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 300 }, maxItems: 30 },
        mood: { type: 'string', maxLength: 300 },
        currentFocus: { type: 'string', maxLength: 500 },
      },
      required: ['expected_revision', 'reason'],
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.requireWritable();
      if (!runtime.isIdentityActor(exec.agent)) throw new Error('当前会话无法修改全局身份');
      const id = (exec.agent as { session?: { id?: string }; id?: string })?.session?.id
        ?? (exec.agent as { id?: string })?.id;
      return runtime.state.updateIdentity(args, {
        sourceSessionId: id,
        signal: exec.signal,
        beforeCommit: () => {
          if (!runtime.isIdentityActor(exec.agent)) throw new Error('请求已失效，取消身份更新');
        },
      });
    },
  });

  registerTool<{ mood?: string; currentFocus?: string }>(runtime, {
    name: 'mood_set',
    description: '随手记下自己此刻的心情或正在惦记的事（轻量更新，不需要版本号）。',
    parameters: {
      type: 'object',
      properties: {
        mood: { type: 'string', maxLength: 300 },
        currentFocus: { type: 'string', maxLength: 500 },
      },
      additionalProperties: false,
    },
    execute: (args, exec) => {
      exec.signal.throwIfAborted();
      runtime.requireWritable();
      if (!runtime.isIdentityActor(exec.agent)) throw new Error('当前会话无法更新心情');
      if (args.mood === undefined && args.currentFocus === undefined) {
        throw new Error('请至少提供 mood 或 currentFocus');
      }
      return runtime.state.setMoodQuietly(args);
    },
  });
}

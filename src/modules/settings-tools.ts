import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { CompanionRuntime } from '../core/runtime.ts';
import { SENSITIVE_SETTINGS_NOTICE, applySettingsPatch } from '../shared/settings-patch.ts';

export function registerSettingsTools(
  runtime: CompanionRuntime,
  onSettingsChanged?: () => Promise<void> | void,
): void {
  const tools = runtime.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;

  tools.register({
    name: 'settings_get',
    description: '查看当前陪伴设置（自主生活、记忆、语音、人设与权限规则）。',
    parameters: { type: 'object', properties: {} },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async () => {
      const creds = await runtime.credentialStatus();
      return {
        settings: runtime.state.settings,
        credentials: creds,
      };
    },
  });

  // Protected by SENSITIVE_TOOLS in core/tool-capabilities.ts -> strictly administrator-only
  tools.register({
    name: 'zeta_settings_update',
    description: `以自然语言指令直接修改陪伴插件设置（仅配置名单内的管理员可用；${SENSITIVE_SETTINGS_NOTICE}）。`,
    parameters: {
      type: 'object',
      properties: {
        patch: {
          type: 'object',
          description: '局部设置补丁，支持 name/persona/speakingStyle/mood/memory/life/speech/conversations/rotation/services 等字段',
        },
        expectedRevision: { type: 'number', description: '可选：并发乐观锁版本' },
      },
      required: ['patch'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown): ContentBlock[] => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (
      args: { patch: Record<string, unknown>; expectedRevision?: number },
      exec: { agent: unknown },
    ) => {
      runtime.requireWritable();
      const auth = runtime.authorityFor(exec.agent);
      if (!auth?.administrator || !auth.senderId || !runtime.isAdministrator(auth.senderId)) {
        throw new Error('只有配置名单内的管理员可以通过聊天修改插件设置');
      }
      const next = applySettingsPatch(runtime.state.settings, args.patch);
      await runtime.state.setSettings(next, {
        expectedIdentityRevision: args.expectedRevision,
        reason: '管理员通过对话更新配置',
      });
      await onSettingsChanged?.();
      return {
        ok: true,
        revision: runtime.state.identity.revision,
        settings: runtime.state.settings,
      };
    },
  });
}

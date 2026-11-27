import { SENSITIVE_SETTINGS_NOTICE, applySettingsPatch } from "../shared/settings-patch.js";
import { registerJsonTool } from "../shared/tool-output.js";
export function registerSettingsTools(runtime, onSettingsChanged) {
    registerJsonTool(runtime.ctx, {
        name: 'settings_get',
        description: '查看当前陪伴设置（自主生活、记忆、语音、人设与权限规则）。',
        parameters: { type: 'object', properties: {} },
        execute: async () => {
            const creds = await runtime.credentialStatus();
            return {
                settings: runtime.state.settings,
                credentials: creds,
            };
        },
    });
    // Protected by SENSITIVE_TOOLS in core/tool-capabilities.ts -> strictly administrator-only
    registerJsonTool(runtime.ctx, {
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
        execute: async (args, exec) => {
            runtime.requireWritable();
            const isHost = runtime.isHostAgent(exec.agent);
            const auth = runtime.authorityFor(exec.agent);
            if (!isHost && (!auth?.administrator || !auth.senderId || !runtime.isAdministrator(auth.senderId))) {
                throw new Error('只有配置名单内的管理员或本地宿主会话可以修改插件设置');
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
//# sourceMappingURL=settings-tools.js.map
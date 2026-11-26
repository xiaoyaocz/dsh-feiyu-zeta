import { qqConversationKey } from "../core/state.js";
const STOP_PHRASES = new Set([
    '停', '停下', '停止', '别说了', '闭嘴', '算了', '暂停', '取消', '打住',
    'stop', 'cancel', 'abort',
]);
export function isNaturalStopPhrase(text) {
    const cleaned = text.trim().toLowerCase().replace(/[。！!.~～,，\s]+$/g, '');
    return STOP_PHRASES.has(cleaned);
}
const HELP_TEXT = [
    '可用指令：',
    '/help - 查看帮助',
    '/new - 归档记忆并新开一段对话',
    '/stop - 停止当前回复',
    '/compact - 压缩当前上下文',
    '/status - 查看当前对话状态',
    '/model [provider:model|reset] - 查看或切换对话模型',
    '/thinking [等级|reset] - 查看或切换模型思考等级',
    '/preset [presetId|reset] - 查看或切换预设',
    '/tokens - 查看 Token 用量',
    '/export - 导出当前会话摘要（私聊/管理员）',
].join('\n');
export async function handleSlashCommand(cmdCtx, deps) {
    const raw = cmdCtx.text.trim();
    if (!raw.startsWith('/'))
        return false;
    const spaceIdx = raw.search(/\s/);
    const command = (spaceIdx >= 0 ? raw.slice(1, spaceIdx) : raw.slice(1)).toLowerCase();
    const arg = spaceIdx >= 0 ? raw.slice(spaceIdx + 1).trim() : '';
    const isOwner = deps.runtime.isAdministrator(cmdCtx.senderId);
    const convKey = qqConversationKey(deps.runtime.appId, cmdCtx.scope, cmdCtx.peerId);
    switch (command) {
        case 'help':
        case 'start': {
            await deps.sendReply(cmdCtx.replyTarget, HELP_TEXT);
            return true;
        }
        case 'stop': {
            const wasActive = deps.manager.getStatus(cmdCtx.scope, cmdCtx.peerId).active;
            deps.manager.interrupt(cmdCtx.scope, cmdCtx.peerId);
            await deps.sendReply(cmdCtx.replyTarget, wasActive ? '好，停下来了。' : '当前没有在说的内容。');
            return true;
        }
        case 'new':
        case 'reset': {
            const wasActive = deps.manager.getStatus(cmdCtx.scope, cmdCtx.peerId).active;
            if (deps.rotator) {
                const res = await deps.rotator.rotateConversation(cmdCtx.scope, cmdCtx.peerId, 'manual_command', { force: true });
                await deps.sendReply(cmdCtx.replyTarget, res.handover?.summary || wasActive
                    ? '这段对话先翻篇啦，重点和前情都已记进记忆并做好交接，我们接着聊~'
                    : '已经是新的开始啦。');
                return true;
            }
            await deps.runtime.distiller?.flushConversation(convKey, { force: true }).catch(() => { });
            await deps.manager.remove(cmdCtx.scope, cmdCtx.peerId);
            await deps.sendReply(cmdCtx.replyTarget, wasActive ? '这段对话先翻篇，记住的事都留着呢，我们接着聊。' : '已经是新的开始啦。');
            return true;
        }
        case 'compact': {
            const outcome = await deps.manager.compact(cmdCtx.scope, cmdCtx.peerId);
            if (outcome.ok) {
                await deps.sendReply(cmdCtx.replyTarget, `已整理压缩当前会话上下文（归档 ${outcome.shadowed} 条记录）。`);
            }
            else {
                await deps.sendReply(cmdCtx.replyTarget, outcome.message || `当前无法压缩上下文 (${outcome.reason})`);
            }
            return true;
        }
        case 'status': {
            const status = deps.manager.getStatus(cmdCtx.scope, cmdCtx.peerId);
            const handover = deps.runtime.memory.getHandover(convKey);
            const activeEffort = status.reasoningEffort || status.defaultReasoningEffort;
            const modelLine = status.provider && status.model
                ? `${status.provider}:${status.model}`
                : status.defaultProvider && status.defaultModel
                    ? `${status.defaultProvider}:${status.defaultModel}（默认）`
                    : '宿主默认';
            const lines = [
                `会话：${status.active ? `进行中 (${status.messageCount} 条消息)` : '未激活'}`,
                `模型：${modelLine}${activeEffort ? `（思考：${activeEffort}）` : ''}`,
                `预设：${status.preset || status.defaultPreset || '宿主默认'}`,
                `心情：${deps.runtime.state.identity.mood}`,
                ...(handover?.rotatedAt ? [`上次轮转：${new Date(handover.rotatedAt).toLocaleString('zh-CN')}`] : []),
            ];
            await deps.sendReply(cmdCtx.replyTarget, lines.join('\n'));
            return true;
        }
        case 'tokens': {
            const usage = deps.manager.getTokenUsage(cmdCtx.scope, cmdCtx.peerId);
            const total = usage.input + usage.output;
            if (!total) {
                await deps.sendReply(cmdCtx.replyTarget, '当前暂无 Token 统计。');
                return true;
            }
            await deps.sendReply(cmdCtx.replyTarget, `本轮上下文：\n- 输入：${usage.input}\n- 输出：${usage.output}\n- 总计：${total}${usage.cacheRead ? `\n- 缓存命中：${usage.cacheRead}` : ''}`);
            return true;
        }
        case 'model': {
            if (cmdCtx.scope === 'group' && !isOwner && arg) {
                await deps.sendReply(cmdCtx.replyTarget, '群聊里只有管理员可以切换模型。');
                return true;
            }
            if (!arg) {
                const eff = deps.manager.getEffectiveModel(cmdCtx.scope, cmdCtx.peerId);
                const list = await deps.manager.listAvailableModels();
                const available = list.slice(0, 8).map((m) => `${m.provider}:${m.id}`).join('\n');
                await deps.sendReply(cmdCtx.replyTarget, `当前模型：${eff ? `${eff.provider}:${eff.model}${eff.reasoningEffort ? `（思考：${eff.reasoningEffort}）` : ''}` : '未配置'}${available ? `\n可用示例：\n${available}` : ''}`);
                return true;
            }
            if (arg === 'reset' || arg === 'default') {
                deps.manager.clearModelOverride(cmdCtx.scope, cmdCtx.peerId);
                await deps.sendReply(cmdCtx.replyTarget, '已恢复默认模型。');
                return true;
            }
            const sep = arg.indexOf(':');
            const provider = sep >= 0 ? arg.slice(0, sep).trim() : '';
            const model = sep >= 0 ? arg.slice(sep + 1).trim() : arg;
            let targetRoute;
            if (provider && model) {
                targetRoute = { provider, model };
            }
            else {
                const found = (await deps.manager.listAvailableModels()).find((m) => m.id === model);
                if (found)
                    targetRoute = { provider: found.provider, model: found.id };
            }
            if (!targetRoute) {
                await deps.sendReply(cmdCtx.replyTarget, '格式：/model provider:modelId 或 /model reset');
                return true;
            }
            try {
                await deps.manager.setModelOverride(cmdCtx.scope, cmdCtx.peerId, targetRoute);
                await deps.sendReply(cmdCtx.replyTarget, `已切换模型为 ${targetRoute.provider}:${targetRoute.model}`);
            }
            catch (error) {
                await deps.sendReply(cmdCtx.replyTarget, error instanceof Error ? error.message : '切换模型失败');
            }
            return true;
        }
        case 'thinking':
        case 'effort': {
            if (cmdCtx.scope === 'group' && !isOwner && arg) {
                await deps.sendReply(cmdCtx.replyTarget, '群聊里只有管理员可以切换思考等级。');
                return true;
            }
            if (!arg) {
                const eff = await deps.manager.modelResolver.resolveEffectiveRoute(`qqbot:${deps.runtime.appId}:${cmdCtx.scope}:${cmdCtx.peerId}`);
                const cap = eff ? await deps.manager.modelResolver.resolveModelReasoning(eff.provider, eff.model) : { known: false };
                const effortsText = cap.reasoning?.efforts.length
                    ? cap.reasoning.efforts.map((e) => `${e.id}${e.name && e.name !== e.id ? ` (${e.name})` : ''}`).join('、')
                    : cap.known
                        ? '当前模型未开放思考等级调节'
                        : '未知（支持透传 low / medium / high 等级）';
                await deps.sendReply(cmdCtx.replyTarget, `当前模型：${eff ? `${eff.provider}:${eff.model}` : '未配置'}\n当前思考等级：${eff?.reasoningEffort || '默认'}\n支持等级：${effortsText}`);
                return true;
            }
            if (arg === 'reset' || arg === 'default') {
                try {
                    const next = await deps.manager.setReasoningEffortOverride(cmdCtx.scope, cmdCtx.peerId, undefined);
                    await deps.sendReply(cmdCtx.replyTarget, `已将 ${next.provider}:${next.model} 的思考等级恢复为默认。`);
                }
                catch (error) {
                    await deps.sendReply(cmdCtx.replyTarget, error instanceof Error ? error.message : '恢复思考等级失败');
                }
                return true;
            }
            try {
                const next = await deps.manager.setReasoningEffortOverride(cmdCtx.scope, cmdCtx.peerId, arg);
                await deps.sendReply(cmdCtx.replyTarget, `已设置 ${next.provider}:${next.model} 思考等级为：${next.reasoningEffort}`);
            }
            catch (error) {
                await deps.sendReply(cmdCtx.replyTarget, error instanceof Error ? error.message : '设置思考等级失败');
            }
            return true;
        }
        case 'preset': {
            if (cmdCtx.scope === 'group' && !isOwner && arg) {
                await deps.sendReply(cmdCtx.replyTarget, '群聊里只有管理员可以切换预设。');
                return true;
            }
            if (!arg) {
                const eff = deps.manager.getEffectivePreset(cmdCtx.scope, cmdCtx.peerId);
                const presets = await deps.manager.listPresets();
                await deps.sendReply(cmdCtx.replyTarget, `当前预设：${eff || '宿主默认'}\n可选：${presets.map((p) => p.id).join(', ') || '(无)'}`);
                return true;
            }
            if (arg === 'reset' || arg === 'default') {
                const res = await deps.manager.clearPresetOverride(cmdCtx.scope, cmdCtx.peerId);
                await deps.sendReply(cmdCtx.replyTarget, res.ok ? '已恢复默认预设。' : (res.message || '恢复预设失败'));
                return true;
            }
            const res = await deps.manager.setPresetOverride(cmdCtx.scope, cmdCtx.peerId, arg);
            await deps.sendReply(cmdCtx.replyTarget, res.ok ? `已切换预设为 ${arg}` : (res.message || `切换预设失败 (${res.reason})`));
            return true;
        }
        case 'export': {
            if (cmdCtx.scope === 'group' && !isOwner) {
                await deps.sendReply(cmdCtx.replyTarget, '群聊里只有管理员可导出对话。');
                return true;
            }
            const md = deps.manager.exportMarkdown(cmdCtx.scope, cmdCtx.peerId);
            if (!md) {
                await deps.sendReply(cmdCtx.replyTarget, '当前没有可导出的会话记录。');
                return true;
            }
            await deps.sendReply(cmdCtx.replyTarget, md.length > 3500 ? `${md.slice(0, 3500)}\n...(已截断)` : md);
            return true;
        }
        default:
            return false;
    }
}
//# sourceMappingURL=commands.js.map
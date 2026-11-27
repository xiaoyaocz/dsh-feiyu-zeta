import { join } from 'node:path';
import { accessPolicy, contentSanitizer, errorHandler, mentionGate, messageFilter, QQBot, typingIndicator, } from '@tencent-connect/qqbot-nodejs';
import { SessionManager } from "../core/session-manager.js";
import { SessionRotator } from "../core/session-rotator.js";
import { buildUserAgent } from "../shared/utils.js";
import { InboundBatcher } from "./batcher.js";
import { handleSlashCommand } from "./commands.js";
import { registerConversationTools } from "./conversations.js";
import { extractAllMsgElements, registerForwardTool } from "./forwarded.js";
import { GatewayWatchdog } from "./gateway-watchdog.js";
import { evaluateGroupTrigger } from "./group-trigger.js";
import { GroupHistoryStore } from "./history-store.js";
import { processInboundBatch } from "./inbound.js";
import { ApprovalChannel, QuestionChannel } from "./interactions.js";
import { registerSendFileTool, sendMediaFile, startMediaCleanup } from "./media-send.js";
import { OutboundCoordinator, registerChatSkipTool } from "./outbound.js";
import { ReplyLimiter, TargetCache } from "./reply-control.js";
import { registerVisionTool } from "./vision.js";
const INTENTS_GROUP_C2C_INTERACTION = (1 << 25) | (1 << 26);
const INTENTS_GROUP_C2C_ONLY = 1 << 25;
function mapRawAttachments(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.map((a) => ({
        content_type: a.content_type || 'application/octet-stream',
        filename: a.filename || 'attachment',
        size: a.size ?? 0,
        url: a.url || '',
        width: a.width,
        height: a.height,
        asr_refer_text: a.asr_refer_text,
        voice_wav_url: a.voice_wav_url,
    }));
}
function extractQuotedInfo(msg) {
    const extracted = extractAllMsgElements(msg.msgElements, msg.raw);
    const quotedAttachments = extracted.attachments.length
        ? extracted.attachments.map((a) => ({
            contentType: a.contentType || 'application/octet-stream',
            filename: a.filename,
            url: a.url,
            asrText: a.asrText,
            voiceWavUrl: a.voiceWavUrl,
        }))
        : undefined;
    return {
        ...(extracted.combinedText ? { quotedText: extracted.combinedText } : {}),
        ...(quotedAttachments ? { quotedAttachments } : {}),
    };
}
export async function bootstrapGateway(options) {
    const { ctx, config, runtime, logger } = options;
    const mediaRoot = join(runtime.dataDir, 'qq-media');
    const limiter = new ReplyLimiter();
    const targetCache = new TargetCache();
    const history = new GroupHistoryStore(config.historyLimit);
    let activeBot;
    let activeIntents;
    let fatalCloseStopped = false;
    let connectionEpoch = 0;
    let disposed = false;
    const connectionState = {
        status: config.appId.trim() && config.appSecret.trim() ? 'connecting' : 'unbound',
        appId: config.appId.trim() || undefined,
        inboundCount: 0,
    };
    const watchdog = new GatewayWatchdog({
        getState: () => ({
            status: connectionState.status,
            bot: activeBot,
            disposed,
            hasCredentials: config.zeta?.connectQQ !== false && Boolean(config.appId.trim() && config.appSecret.trim()),
        }),
        onTriggerReconnect: (reason) => {
            if (disposed || fatalCloseStopped)
                return;
            logger.warn(`[qq/gateway] 触发自动重连 (${reason})`);
            void startConnection(config.appId, config.appSecret, activeIntents, { preserveBackoff: true });
        },
        logger,
    });
    const requireBot = () => {
        if (!activeBot)
            throw new Error('QQ 机器人尚未连接或未配置凭据');
        return activeBot;
    };
    const sendTextWithReceipt = async (target, text) => {
        const bot = requireBot();
        const resolved = targetCache.resolve(target, limiter);
        if (resolved.msgId)
            limiter.consume(resolved.msgId);
        return bot.sendText({ scope: resolved.scope, targetId: resolved.targetId, msgId: resolved.msgId }, text);
    };
    const sendReplyText = async (target, text) => {
        await sendTextWithReceipt(target, text);
    };
    const questionChannel = new QuestionChannel(async (target, text, keyboard) => {
        const bot = requireBot();
        const resolved = targetCache.resolve(target, limiter);
        if (resolved.msgId)
            limiter.consume(resolved.msgId);
        try {
            await bot.sendTextWithKeyboard(resolved, text, keyboard);
        }
        catch {
            try {
                await bot.sendMarkdown(resolved, text, { keyboard });
            }
            catch {
                await bot.sendText({ scope: resolved.scope, targetId: resolved.targetId, msgId: resolved.msgId }, text);
            }
        }
    }, config.askTimeoutMs, logger);
    const approvalChannel = new ApprovalChannel(async (target, text, keyboard) => {
        const bot = requireBot();
        const resolved = targetCache.resolve(target, limiter);
        if (resolved.msgId)
            limiter.consume(resolved.msgId);
        try {
            await bot.sendTextWithKeyboard(resolved, text, keyboard);
        }
        catch {
            try {
                await bot.sendMarkdown(resolved, text, { keyboard });
            }
            catch {
                await bot.sendText({ scope: resolved.scope, targetId: resolved.targetId, msgId: resolved.msgId }, text);
            }
        }
    }, config.askTimeoutMs, (senderId) => !!senderId && runtime.isAdministrator(senderId), logger);
    const agentsRegistry = ctx.get('agents');
    const manager = new SessionManager(ctx, agentsRegistry, config, logger, runtime.dataDir);
    manager.questionChannel = questionChannel;
    manager.approvalChannel = approvalChannel;
    manager.getDefaultPermissionMode = () => runtime.disposed || runtime.state.closed
        ? 'danger-full-access'
        : runtime.state.settings.security.defaultPermissionMode;
    const rotator = new SessionRotator({
        runtime,
        manager,
        distiller: runtime.distiller,
        logger,
        sendNotice: async (scope, peerId, text) => {
            if (!activeBot)
                return;
            await sendReplyText({ scope, targetId: peerId }, text);
        },
    });
    const outbound = new OutboundCoordinator({
        ctx,
        getBot: () => activeBot,
        config,
        runtime,
        manager,
        limiter,
        targetCache,
        logger,
        onBotReply: (scope, peerId, text, msgId) => {
            if (scope === 'group') {
                const senderName = runtime.disposed || runtime.state.closed ? '大肥鱼' : runtime.state.identity.name;
                history.push(peerId, {
                    msgId: msgId || `bot-${Date.now()}`,
                    senderId: config.appId,
                    senderName,
                    content: text.slice(0, 300),
                    timestamp: Date.now(),
                    mentionedBot: false,
                    isBot: true,
                });
            }
        },
    });
    const batcher = new InboundBatcher({
        resolveTiming: () => runtime.disposed || runtime.state.closed
            ? { c2cWaitMs: 1500, c2cMaxWaitMs: 5000, groupWaitMs: 2500, groupMentionWaitMs: 1500, groupMaxWaitMs: 8000 }
            : runtime.state.settings.chat,
        maxQueue: config.maxQueue,
        logger,
        onBatch: async (batch) => {
            await processInboundBatch(batch, {
                ctx,
                config,
                runtime,
                manager,
                rotator,
                outbound,
                history,
                sendQuickReply: sendReplyText,
                resolveApiGateway: () => activeBot?.api,
                takePendingPrefix: (key, predicate) => batcher.takePendingPrefix(key, predicate),
                logger,
            });
        },
    });
    // Register QQ-specific companion tools
    registerChatSkipTool(runtime);
    registerSendFileTool(runtime);
    registerVisionTool(runtime, () => config.vision, (explicit) => manager.modelResolver.resolveVisionRoute(explicit));
    registerConversationTools(runtime, () => manager);
    registerForwardTool({
        ctx,
        resolveApiGateway: () => activeBot?.api,
        logger,
    });
    runtime.attachGateway({
        manager,
        sender: {
            sendMarkdown: (target, content) => sendTextWithReceipt(target, content),
        },
        mediaSender: {
            sendImage: (target, src) => requireBot().sendImage(target, src),
            sendVideo: (target, src) => requireBot().sendVideo(target, src),
            sendVoice: (target, src) => requireBot().sendVoice(target, src),
            sendFile: (target, src, opts) => requireBot().sendFile(target, src, opts),
        },
        sendMediaFile: (target, filePath) => {
            const bot = requireBot();
            return sendMediaFile({
                mediaSender: {
                    sendImage: (t, src) => bot.sendImage(t, src),
                    sendVideo: (t, src) => bot.sendVideo(t, src),
                    sendVoice: (t, src) => bot.sendVoice(t, src),
                    sendFile: (t, src, opts) => bot.sendFile(t, src, opts),
                },
                target,
                filePath,
                mediaConfig: config.media,
                logger,
            });
        },
        mediaRoot,
        onProactiveSent: (scope, peerId, text, proactiveId) => {
            if (scope === 'group') {
                const senderName = runtime.disposed || runtime.state.closed ? '大肥鱼' : runtime.state.identity.name;
                history.push(peerId, {
                    msgId: `proactive-${proactiveId}`,
                    senderId: config.appId,
                    senderName,
                    content: text.slice(0, 300),
                    timestamp: Date.now(),
                    mentionedBot: false,
                    isBot: true,
                });
            }
        },
    }, config.appId);
    outbound.start();
    const wireBot = (bot, epoch, customIntents) => {
        bot.use(errorHandler());
        bot.use(messageFilter({ skipSelfEcho: false }));
        bot.use((mwCtx, next) => accessPolicy({
            c2c: { mode: config.access.c2cMode, allow: config.access.c2cAllow },
            group: { mode: config.access.groupMode, allow: config.access.groupAllow },
            onBlock: (blockedCtx, reason) => {
                logger.warn(`[qq/gateway] 拦截 ${blockedCtx.message.kind} 消息 (sender=${blockedCtx.message.senderId}): ${reason}`);
            },
        })(mwCtx, next));
        bot.use(mentionGate({
            resolveConfig: () => ({ requireMentionInGroup: config.requireMention }),
            ignoreOtherMentions: false,
            passthrough: true,
        }));
        bot.use(contentSanitizer({ parseFaceTags: true }));
        bot.use(typingIndicator());
        bot.on('message', async (mwCtx, msg) => {
            if (epoch !== connectionEpoch || disposed)
                return;
            watchdog.onActivity();
            if (msg.kind !== 'c2c' && msg.kind !== 'group')
                return;
            connectionState.inboundCount += 1;
            const scope = msg.kind;
            const peerId = scope === 'group' ? (msg.groupOpenid || msg.replyTarget.targetId) : (msg.senderId || msg.replyTarget.targetId);
            if (!peerId)
                return;
            const replyTarget = {
                scope,
                targetId: peerId,
                msgId: msg.messageId,
            };
            limiter.recordAvailable(msg.messageId);
            targetCache.cacheMsgId(scope, peerId, msg.messageId);
            if (scope === 'group' && config.appId && msg.senderId) {
                try {
                    runtime.memory.observeGroupMember({
                        appId: config.appId,
                        groupOpenId: peerId,
                        memberOpenId: msg.senderId,
                        displayName: msg.senderName || msg.senderId.slice(0, 6),
                        seenAt: Date.now(),
                    });
                }
                catch {
                    // Ignore non-fatal member discovery error
                }
            }
            const mentionState = mwCtx.state.mention;
            const explicitBotMention = Array.isArray(msg.mentions) && msg.mentions.some((m) => m?.is_you === true);
            const mentionedBot = scope === 'group'
                ? (mentionState?.wasMentioned ?? mentionState?.mentioned ?? explicitBotMention)
                : true;
            const mentionedOtherOnly = scope === 'group' &&
                !mentionedBot &&
                Array.isArray(msg.mentions) &&
                msg.mentions.length > 0;
            const text = (msg.content || '').trim();
            const quoted = extractQuotedInfo(msg);
            if (scope === 'group') {
                history.push(peerId, {
                    msgId: msg.messageId,
                    senderId: msg.senderId,
                    senderName: msg.senderName || msg.senderId.slice(0, 6),
                    content: text || (msg.attachments?.length ? '[附件]' : ''),
                    timestamp: Date.now(),
                    mentionedBot,
                    refIdx: msg.msgIdx,
                });
            }
            if (text.startsWith('/') && (scope !== 'group' || mentionedBot || !config.requireMention)) {
                const handled = await handleSlashCommand({ scope, peerId, senderId: msg.senderId, text, replyTarget }, { runtime, manager, rotator, sendReply: sendReplyText, logger });
                if (handled)
                    return;
            }
            let triggerReason;
            if (scope === 'group') {
                const settingsReady = !runtime.disposed && !runtime.state.closed;
                const chatCfg = settingsReady ? runtime.state.settings.chat : undefined;
                const effectiveMode = config.requireMention
                    ? 'mention_only'
                    : (chatCfg?.groupReplyMode ?? 'smart_all');
                const botName = settingsReady ? runtime.state.identity.name : '小鲸鱼';
                const refMsgId = msg.raw?.message_reference?.message_id;
                const refMsgIdx = msg.refMsgIdx;
                const repliedToBot = history.isReplyToBot(peerId, {
                    refMsgId,
                    refMsgIdx,
                    quotedText: quoted.quotedText,
                });
                const verdict = evaluateGroupTrigger({
                    mode: effectiveMode,
                    mentionedBot,
                    mentionedOtherOnly,
                    repliedToBot,
                    text,
                    botName,
                    aliases: chatCfg?.groupTriggerAliases,
                });
                if (!verdict.shouldProcess) {
                    logger.debug(`[qq/gateway] 群聊旁听忽略无关消息 (group=${peerId}, mode=${effectiveMode}, sender=${msg.senderId})`);
                    return;
                }
                if (verdict.triggerReason !== 'ignored') {
                    triggerReason = verdict.triggerReason;
                }
            }
            const queued = {
                scope,
                peerId,
                senderId: msg.senderId,
                senderName: msg.senderName || msg.senderId,
                msgId: msg.messageId,
                text,
                mentionedBot,
                ...(mentionedOtherOnly ? { mentionedOtherOnly: true } : {}),
                attachments: mapRawAttachments(msg.attachments),
                quotedText: quoted.quotedText,
                quotedAttachments: quoted.quotedAttachments,
                rawPayload: msg.raw,
                replyTarget,
                receivedAt: Date.now(),
                ...(triggerReason ? { triggerReason } : {}),
            };
            const res = batcher.enqueue(queued);
            if (!res.accepted && res.reason) {
                await sendReplyText(replyTarget, res.reason).catch(() => { });
            }
        });
        bot.on('interaction', async (_iCtx, event) => {
            if (epoch !== connectionEpoch || disposed)
                return;
            watchdog.onActivity();
            const rawEvent = event;
            const operator = rawEvent.user_openid;
            const handled = questionChannel.handleInteraction(event) || approvalChannel.handleInteraction(event, operator);
            if (handled && rawEvent.id) {
                await bot.acknowledgeInteraction(rawEvent.id, 0).catch(() => { });
            }
        });
        bot.on('rawEvent', async (rawCtx) => {
            if (epoch !== connectionEpoch || disposed)
                return;
            watchdog.onActivity();
            const data = rawCtx.data;
            if (!data)
                return;
            if (rawCtx.eventType === 'GROUP_ADD_ROBOT' && data.group_openid) {
                targetCache.cacheEventId('group', data.group_openid, data.id);
                await runtime.state.observeConversation({
                    appId: config.appId,
                    scope: 'group',
                    peerId: data.group_openid,
                    title: `群聊 · ${data.group_openid.slice(0, 8)}`,
                    active: true,
                    seenAt: Date.now(),
                }).catch(() => { });
            }
            else if (rawCtx.eventType === 'GROUP_DEL_ROBOT' && data.group_openid) {
                await runtime.state.observeConversation({
                    appId: config.appId,
                    scope: 'group',
                    peerId: data.group_openid,
                    active: false,
                    seenAt: Date.now(),
                }).catch(() => { });
            }
            else if (rawCtx.eventType === 'FRIEND_ADD' && data.openid) {
                targetCache.cacheEventId('c2c', data.openid, data.id);
                await runtime.state.observeConversation({
                    appId: config.appId,
                    scope: 'c2c',
                    peerId: data.openid,
                    active: true,
                    seenAt: Date.now(),
                }).catch(() => { });
            }
            else if (rawCtx.eventType === 'FRIEND_DEL' && data.openid) {
                await runtime.state.observeConversation({
                    appId: config.appId,
                    scope: 'c2c',
                    peerId: data.openid,
                    active: false,
                    seenAt: Date.now(),
                }).catch(() => { });
            }
        });
        bot.on('ready', () => {
            if (epoch !== connectionEpoch || disposed)
                return;
            fatalCloseStopped = false;
            watchdog.onConnected();
            watchdog.attachCurrentSocket(bot?.gateway?.currentWs);
            connectionState.status = 'connected';
            connectionState.appId = bot.appId;
            connectionState.connectedAt = Date.now();
            connectionState.lastError = undefined;
            connectionState.lastCloseCode = undefined;
            logger.info(`[qq/gateway] QQ 机器人已连接 (appId=${bot.appId})`);
        });
        bot.on('resumed', () => {
            if (epoch !== connectionEpoch || disposed)
                return;
            fatalCloseStopped = false;
            watchdog.onConnected();
            watchdog.attachCurrentSocket(bot?.gateway?.currentWs);
            connectionState.status = 'connected';
            connectionState.appId = bot.appId;
            connectionState.connectedAt = Date.now();
            connectionState.lastError = undefined;
            connectionState.lastCloseCode = undefined;
            logger.info(`[qq/gateway] QQ 网关会话已恢复 (appId=${bot.appId})`);
        });
        bot.on('error', (err) => {
            if (epoch !== connectionEpoch || disposed)
                return;
            watchdog.onProgress();
            connectionState.lastError = err.message;
            if (connectionState.status !== 'connected') {
                connectionState.status = 'error';
            }
            logger.warn(`[qq/gateway] QQBot 错误: ${err.message}`);
        });
        try {
            bot.on('disconnected', (evt) => {
                if (epoch !== connectionEpoch || disposed)
                    return;
                watchdog.onProgress();
                connectionState.lastCloseCode = evt.code;
                if ((evt.code === 4914 || evt.code === 4915) && !disposed) {
                    const nextIntents = customIntents === undefined
                        ? INTENTS_GROUP_C2C_INTERACTION
                        : customIntents === INTENTS_GROUP_C2C_INTERACTION
                            ? INTENTS_GROUP_C2C_ONLY
                            : undefined;
                    if (nextIntents !== undefined) {
                        logger.warn(`[qq/gateway] 网关以 intents 限制断开 (code=${evt.code})，降级 intents=0x${nextIntents.toString(16)} 重试`);
                        void startConnection(config.appId, config.appSecret, nextIntents, { preserveBackoff: true });
                        return;
                    }
                    fatalCloseStopped = true;
                    watchdog.cancelReconnect();
                    connectionState.status = 'error';
                    connectionState.lastError = evt.reason || `网关权限受限或机器人已下线 (${evt.code})`;
                    logger.error(`[qq/gateway] 收到不可自动恢复断线码 (${evt.code})，停止自动重连`);
                    return;
                }
                connectionState.status = evt.willReconnect ? 'connecting' : 'disconnected';
                if (evt.reason)
                    connectionState.lastError = `连接断开 (${evt.code}): ${evt.reason}`;
                logger.warn(`[qq/gateway] QQBot 断线 (code=${evt.code}, willReconnect=${evt.willReconnect}): ${evt.reason}`);
                if (!evt.willReconnect && !disposed) {
                    connectionState.status = 'connecting';
                    watchdog.scheduleReconnect(`网关断开且底层未自动重连 (code=${evt.code})`);
                }
            });
        }
        catch {
            // Older transport guard
        }
    };
    const stopActiveBot = () => {
        connectionEpoch += 1;
        const prev = activeBot;
        activeBot = undefined;
        if (prev) {
            try {
                prev.stop();
            }
            catch {
                // Ignore stop error
            }
        }
    };
    const startConnection = async (appId, appSecret, customIntents, opts) => {
        stopActiveBot();
        const cleanId = appId.trim();
        const cleanSecret = appSecret.trim();
        config.appId = cleanId;
        config.appSecret = cleanSecret;
        runtime.appId = cleanId;
        runtime.configureQQ(config);
        activeIntents = customIntents;
        if (!opts?.preserveBackoff) {
            fatalCloseStopped = false;
            watchdog.resetBackoff();
        }
        watchdog.onConnectionStarting();
        if (disposed || config.zeta?.connectQQ === false || !cleanId || !cleanSecret) {
            connectionState.status = 'unbound';
            connectionState.appId = cleanId || undefined;
            connectionState.lastError = undefined;
            connectionState.lastCloseCode = undefined;
            return { ...connectionState };
        }
        const epoch = connectionEpoch;
        connectionState.status = 'connecting';
        connectionState.appId = cleanId;
        connectionState.lastError = undefined;
        connectionState.lastCloseCode = undefined;
        const bot = new QQBot({
            appId: cleanId,
            appSecret: cleanSecret,
            transport: 'websocket',
            baseUrl: process.env.QQBOT_BASE_URL?.replace(/\/+$/, '') || 'https://api.bot.qq.com',
            tokenBaseUrl: process.env.QQBOT_TOKEN_BASE_URL?.replace(/\/+$/, '') || 'https://api.bot.qq.com',
            markdownSupport: false,
            userAgent: buildUserAgent(),
            logger,
            ...(customIntents !== undefined ? { intents: customIntents } : {}),
        });
        wireBot(bot, epoch, customIntents);
        activeBot = bot;
        bot.start()
            .then(() => {
            if (epoch !== connectionEpoch || disposed || fatalCloseStopped)
                return;
            connectionState.status = 'connecting';
            watchdog.scheduleReconnect('QQ 网关连接意外结束');
        })
            .catch((err) => {
            if (epoch !== connectionEpoch || disposed || fatalCloseStopped)
                return;
            const msg = err instanceof Error ? err.message : String(err);
            connectionState.status = 'connecting';
            connectionState.lastError = msg;
            logger.error(`[qq/gateway] 启动或保持 QQ 网关失败: ${msg}`);
            const isAuthError = /HTTP (400|401|403)/.test(msg);
            watchdog.scheduleReconnect(`QQ 网关启动失败: ${msg}`, isAuthError ? { minDelayMs: 60_000 } : undefined);
        });
        return { ...connectionState };
    };
    const stopCleanup = startMediaCleanup(mediaRoot, config.media.ttlHours, logger);
    rotator.start();
    watchdog.start();
    const connect = config.zeta?.connectQQ !== false && Boolean(config.appId.trim() && config.appSecret.trim());
    if (connect) {
        void startConnection(config.appId, config.appSecret);
    }
    return {
        get bot() {
            return activeBot;
        },
        manager,
        rotator,
        clearHistory: () => history.clear(),
        getConnectionStatus: () => ({ ...connectionState }),
        reconnect: (appId, appSecret) => startConnection(appId ?? config.appId, appSecret ?? config.appSecret),
        disconnect: async () => {
            fatalCloseStopped = false;
            watchdog.cancelReconnect();
            stopActiveBot();
            connectionState.status = 'unbound';
            connectionState.lastError = undefined;
            connectionState.lastCloseCode = undefined;
        },
        dispose: async () => {
            disposed = true;
            watchdog.stop();
            stopCleanup();
            await rotator.dispose();
            batcher.dispose();
            outbound.dispose();
            questionChannel.dispose();
            approvalChannel.dispose();
            stopActiveBot();
            await manager.disposeAll();
        },
    };
}
//# sourceMappingURL=gateway.js.map
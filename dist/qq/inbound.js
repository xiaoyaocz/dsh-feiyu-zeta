import { join } from 'node:path';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { splitRequestBatches } from "../core/permissions.js";
import { qqConversationKey } from "../core/state.js";
import { isNaturalStopPhrase } from "./commands.js";
import { downloadAttachments, normalizeDownloadUrl } from "./downloader.js";
import { processInboundFileAttachment } from "./file-reader.js";
import { extractInlineAttachmentsFromText, fetchForwardById, parseMultiMsgTextOrXml, rewriteInlineAttachmentUrls, summarizeForwardedRaw, tryParseNestedForwardBytes, } from "./forwarded.js";
import { transcribeInboundVoice } from "./voice-asr.js";
import { describeImageWithVision, loadImageAttachmentBlock, modelSupportsImage } from "./vision.js";
export function canAbsorbPendingFollowup(candidate, context) {
    if (isNaturalStopPhrase(candidate.text))
        return false;
    if (candidate.attachments.length > 0 || (candidate.quotedAttachments?.length ?? 0) > 0)
        return false;
    if (parseMultiMsgTextOrXml(candidate.text) || (candidate.quotedText && parseMultiMsgTextOrXml(candidate.quotedText))) {
        return false;
    }
    if (summarizeForwardedRaw(candidate.rawPayload))
        return false;
    if (extractInlineAttachmentsFromText(candidate.text).attachments.length > 0 ||
        (candidate.quotedText && extractInlineAttachmentsFromText(candidate.quotedText).attachments.length > 0)) {
        return false;
    }
    if (context.currentIsSingleAdmin) {
        return candidate.senderId === context.adminSenderId;
    }
    if (context.isAdmin(candidate.senderId)) {
        return context.scope === 'group' && context.mergeMixedGroup && context.currentHasAdmin;
    }
    return true;
}
function summarizeBatchUserText(items, isGroup) {
    return items
        .map((item) => {
        const sender = item.senderName || item.senderId;
        const body = item.text.trim();
        const attCount = item.attachments.length;
        const suffix = attCount > 0 ? ` [${attCount}个附件]` : '';
        return isGroup ? `${sender}: ${body}${suffix}` : `${body}${suffix}`;
    })
        .filter(Boolean)
        .join('\n')
        .trim();
}
export async function processInboundBatch(batch, deps) {
    await deps.runtime.waitForMaintenance();
    const mergeMixed = batch.scope === 'group' && deps.runtime.state.settings.chat.mergeMixedGroupAdmin;
    const subBatches = splitRequestBatches(batch.items, (item) => item.senderId, (senderId) => deps.runtime.isAdministrator(senderId), { mergeMixed });
    for (let i = 0; i < subBatches.length; i++) {
        const items = subBatches[i];
        if (!items.length)
            continue;
        await processSubBatch(items, batch.scope, batch.peerId, deps, {
            batchKey: batch.key,
            allowAbsorbPending: i === subBatches.length - 1,
        });
    }
}
async function processSubBatch(items, scope, peerId, deps, options) {
    const last = items[items.length - 1];
    let replyTarget = last.replyTarget;
    const primarySenderId = last.senderId;
    const convKey = qqConversationKey(deps.runtime.appId, scope, peerId);
    const label = scope === 'c2c'
        ? (last.senderName && last.senderName !== primarySenderId ? `私聊 · ${last.senderName}` : `私聊 · ${peerId.slice(0, 8)}`)
        : `群聊 · ${peerId.slice(0, 8)}`;
    await deps.runtime.state.observeConversation({
        appId: deps.runtime.appId,
        scope,
        peerId,
        title: label,
        active: true,
        seenAt: last.receivedAt,
    }).catch(() => { });
    const speakerPersonIds = [];
    const personNameByOpenId = new Map();
    for (const item of items) {
        const person = deps.runtime.memory.observePerson({
            appId: deps.runtime.appId,
            scope,
            openId: item.senderId,
            rawName: item.senderName,
            seenAt: item.receivedAt,
        });
        if (scope === 'group' && deps.runtime.appId) {
            deps.runtime.memory.observeGroupMember({
                appId: deps.runtime.appId,
                groupOpenId: peerId,
                memberOpenId: item.senderId,
                personId: person.id,
                displayName: person.displayName,
                seenAt: item.receivedAt,
            });
        }
        if (!speakerPersonIds.includes(person.id))
            speakerPersonIds.push(person.id);
        personNameByOpenId.set(item.senderId, person.displayName);
    }
    // Handle natural stop phrase when session is actively running
    const currentStatus = deps.manager.getStatus(scope, peerId);
    if (items.length === 1 && currentStatus.active && isNaturalStopPhrase(last.text)) {
        const rec = deps.manager.getSessionRecord(scope, peerId);
        if (rec && rec.agent.status === 'running') {
            deps.manager.interrupt(scope, peerId);
            await deps.sendQuickReply(replyTarget, '好，停下来了。');
            return;
        }
    }
    // Rotate session cleanly before this turn if scheduled / threshold limit became due while idle or offline
    if (deps.rotator) {
        await deps.rotator.maybeRotateBeforeTurn(scope, peerId).catch((err) => {
            deps.logger?.warn(`[session-rotator] pre-turn check failed (${convKey}): ${err instanceof Error ? err.message : String(err)}`);
        });
    }
    const record = await deps.manager.getOrCreate(scope, peerId, primarySenderId, replyTarget);
    await deps.runtime.bindRecord(record);
    const sessionMessageCount = deps.manager.getStatus(scope, peerId).messageCount;
    const timeoutCtl = new AbortController();
    const timeoutTimer = setTimeout(() => {
        timeoutCtl.abort(new Error(`处理超时 (${deps.config.processingTimeoutMs}ms)`));
    }, Math.max(5000, deps.config.processingTimeoutMs));
    timeoutTimer.unref?.();
    // Gather inbound, quoted, inline-serialized, and multi-layer forwarded attachments
    const rawAttachments = [];
    const seenAttachmentUrls = new Set();
    const enqueueAttachment = (att) => {
        const rawUrl = 'url' in att ? att.url : undefined;
        if (rawUrl) {
            const norm = normalizeDownloadUrl(rawUrl);
            if (seenAttachmentUrls.has(norm))
                return;
            seenAttachmentUrls.add(norm);
        }
        rawAttachments.push(att);
    };
    const forwardSummaries = [];
    const seenForwardIds = new Set();
    const pendingForwardIds = [];
    let hasUnexpandedNestedForward = false;
    const collectFromSummary = (summary, dedupAgainstQuoted) => {
        const cleanText = summary.textSummary.trim();
        if (cleanText && (!dedupAgainstQuoted || !dedupAgainstQuoted.includes(cleanText))) {
            if (!forwardSummaries.includes(cleanText))
                forwardSummaries.push(cleanText);
        }
        for (const att of summary.attachments) {
            enqueueAttachment({
                content_type: att.contentType,
                filename: att.filename || 'forward-attachment',
                size: att.size ?? 0,
                url: att.url,
                width: att.width,
                height: att.height,
                asr_refer_text: att.asrText,
                voice_wav_url: att.voiceWavUrl,
            });
        }
        for (const img of summary.imageUrls) {
            enqueueAttachment({
                content_type: 'image/jpeg',
                filename: img.filename,
                size: 0,
                url: img.url,
            });
        }
        for (const fid of summary.forwardIds) {
            if (!seenForwardIds.has(fid)) {
                seenForwardIds.add(fid);
                pendingForwardIds.push(fid);
            }
        }
        if (summary.hasUnexpandedNestedForward)
            hasUnexpandedNestedForward = true;
    };
    for (const item of items) {
        for (const att of item.attachments)
            enqueueAttachment(att);
        if (item.quotedAttachments?.length) {
            for (const qa of item.quotedAttachments)
                enqueueAttachment(qa);
        }
        for (const srcText of [item.text, item.quotedText]) {
            if (!srcText)
                continue;
            const multi = parseMultiMsgTextOrXml(srcText);
            if (multi) {
                collectFromSummary(multi, item.quotedText);
            }
            else {
                const inline = extractInlineAttachmentsFromText(srcText);
                for (const att of inline.attachments) {
                    enqueueAttachment({
                        content_type: att.contentType,
                        filename: att.filename || 'forward-attachment',
                        size: att.size ?? 0,
                        url: att.url,
                        width: att.width,
                        height: att.height,
                        asr_refer_text: att.asrText,
                        voice_wav_url: att.voiceWavUrl,
                    });
                }
                for (const fid of inline.forwardIds) {
                    if (!seenForwardIds.has(fid)) {
                        seenForwardIds.add(fid);
                        pendingForwardIds.push(fid);
                    }
                }
                if (inline.hasUnexpandedNestedForward)
                    hasUnexpandedNestedForward = true;
            }
        }
        const fwd = summarizeForwardedRaw(item.rawPayload);
        if (fwd) {
            collectFromSummary(fwd, item.quotedText);
        }
    }
    // Try automatic API expansion for unexpanded forward IDs (multi-layer recursion up to depth 3)
    const apiGateway = deps.resolveApiGateway?.();
    if (apiGateway && pendingForwardIds.length > 0 && (hasUnexpandedNestedForward || forwardSummaries.length === 0)) {
        let fetchedCount = 0;
        const expandedQueue = pendingForwardIds.map((id) => ({ id, layer: 1 }));
        while (expandedQueue.length > 0 && fetchedCount < 4) {
            const next = expandedQueue.shift();
            if (next.layer > 3)
                continue;
            fetchedCount += 1;
            const fetched = await fetchForwardById(apiGateway, next.id, scope, peerId).catch(() => undefined);
            if (!fetched)
                continue;
            forwardSummaries.push(`[合并转发展开（第 ${next.layer} 层 · ${next.id}）]\n${fetched.textSummary}`);
            for (const att of fetched.attachments) {
                enqueueAttachment({
                    content_type: att.contentType,
                    filename: att.filename || 'forward-attachment',
                    size: att.size ?? 0,
                    url: att.url,
                    width: att.width,
                    height: att.height,
                    asr_refer_text: att.asrText,
                    voice_wav_url: att.voiceWavUrl,
                });
            }
            for (const childId of fetched.forwardIds) {
                if (!seenForwardIds.has(childId)) {
                    seenForwardIds.add(childId);
                    expandedQueue.push({ id: childId, layer: next.layer + 1 });
                }
            }
        }
    }
    const MAX_TURN_ATTACHMENTS = 12;
    const mediaDir = join(deps.runtime.dataDir, 'qq-media');
    const maxBytes = Math.max(1, deps.config.media.maxMB) * 1024 * 1024;
    const downloadResult = await downloadAttachments(rawAttachments.slice(0, MAX_TURN_ATTACHMENTS), mediaDir, {
        maxBytes,
        timeoutMs: 20_000,
        signal: timeoutCtl.signal,
        logger: deps.logger,
    });
    // Check if any downloaded file attachment is itself a nested MultiMsg XML/JSON/chat-record -> expand recursively up to depth 4
    const processedDownloaded = [];
    const allFailures = [...downloadResult.failures];
    const queueToInspect = downloadResult.items.map((att) => ({
        att,
        layer: 1,
    }));
    while (queueToInspect.length > 0) {
        const { att, layer } = queueToInspect.shift();
        if (att.category === 'file' && layer <= 4) {
            const nested = tryParseNestedForwardBytes(att.bytes, att.filename, att.contentType);
            if (nested) {
                forwardSummaries.push(`[嵌套转发文件展开（第 ${layer} 层 · ${att.filename}）]\n${nested.textSummary}`);
                if (nested.hasUnexpandedNestedForward)
                    hasUnexpandedNestedForward = true;
                const nextLayerBatch = [];
                for (const sub of nested.attachments) {
                    const norm = normalizeDownloadUrl(sub.url);
                    if (seenAttachmentUrls.has(norm) || processedDownloaded.length + queueToInspect.length + nextLayerBatch.length >= MAX_TURN_ATTACHMENTS) {
                        continue;
                    }
                    seenAttachmentUrls.add(norm);
                    nextLayerBatch.push({
                        content_type: sub.contentType,
                        filename: sub.filename || `nested-${layer}.jpg`,
                        size: sub.size ?? 0,
                        url: sub.url,
                        width: sub.width,
                        height: sub.height,
                        asr_refer_text: sub.asrText,
                        voice_wav_url: sub.voiceWavUrl,
                    });
                }
                if (nextLayerBatch.length > 0) {
                    const subRes = await downloadAttachments(nextLayerBatch, mediaDir, {
                        maxBytes,
                        timeoutMs: 20_000,
                        signal: timeoutCtl.signal,
                        logger: deps.logger,
                    });
                    allFailures.push(...subRes.failures);
                    for (const subItem of subRes.items) {
                        queueToInspect.push({ att: subItem, layer: layer + 1 });
                    }
                }
                continue;
            }
        }
        processedDownloaded.push(att);
    }
    const recentAttachmentPaths = processedDownloaded.map((a) => a.localPath);
    if (recentAttachmentPaths.length) {
        deps.runtime.noteAttachments(record.agent, recentAttachmentPaths);
    }
    const effectiveRoute = deps.manager.currentModel(record) ?? deps.manager.getEffectiveModel(scope, peerId);
    const nativeImageReady = await modelSupportsImage(deps.ctx, effectiveRoute?.provider, effectiveRoute?.model, timeoutCtl.signal);
    const contentBlocks = [];
    const attachmentNotes = [];
    const urlStatusMap = new Map();
    let mimoKeyPromise;
    const getMimoKey = () => {
        if (!mimoKeyPromise) {
            mimoKeyPromise = deps.runtime.resolveApiKey('mimo').catch(() => undefined);
        }
        return mimoKeyPromise;
    };
    for (const att of processedDownloaded) {
        if (att.category === 'image') {
            let attachedNative = false;
            if (nativeImageReady) {
                const imgRes = await loadImageAttachmentBlock(deps.ctx, att.localPath, att.filename);
                if (imgRes.block) {
                    contentBlocks.push(imgRes.block);
                    attachedNative = true;
                    attachmentNotes.push(`[图片 ${att.filename}，本地路径: ${att.localPath}]`);
                    if (att.url)
                        urlStatusMap.set(normalizeDownloadUrl(att.url), `（已下载并加载图片：${att.filename}）`);
                }
            }
            if (!attachedNative) {
                if (deps.config.vision.enabled) {
                    const vision = await describeImageWithVision({
                        ctx: deps.ctx,
                        visionConfig: deps.config.vision,
                        imagePath: att.localPath,
                        mediaDir,
                        resolveVisionRoute: (explicit) => deps.manager.modelResolver.resolveVisionRoute(explicit),
                        signal: timeoutCtl.signal,
                        logger: deps.logger,
                    });
                    if (vision.ok && vision.description) {
                        attachmentNotes.push(`[图片 ${att.filename} 画面内容: ${vision.description}（本地路径: ${att.localPath}）]`);
                        if (att.url) {
                            urlStatusMap.set(normalizeDownloadUrl(att.url), `（已识图 ${att.filename}：${vision.description.slice(0, 120)}${vision.description.length > 120 ? '...' : ''}）`);
                        }
                        continue;
                    }
                    attachmentNotes.push(`[图片 ${att.filename}（本地路径: ${att.localPath}，暂无法直接识别：${vision.error || '识图未响应'}）]`);
                    if (att.url)
                        urlStatusMap.set(normalizeDownloadUrl(att.url), `（图片已下载至本地 ${att.localPath}，可用 inspect_image 查看）`);
                }
                else {
                    attachmentNotes.push(`[图片 ${att.filename}（本地路径: ${att.localPath}，当前模型不支持看图且未开启辅助识图）]`);
                    if (att.url)
                        urlStatusMap.set(normalizeDownloadUrl(att.url), `（图片已下载至本地 ${att.localPath}）`);
                }
            }
            continue;
        }
        if (att.category === 'voice') {
            const asr = await transcribeInboundVoice({
                filename: att.filename,
                contentType: att.contentType,
                url: att.url,
                voiceWavUrl: att.voiceWavUrl,
                asrReferText: att.asrText,
                mediaDir,
                asrEnabled: deps.runtime.state.speech.asrEnabled,
                mimoApiKey: await getMimoKey(),
                timeoutMs: 25_000,
                signal: timeoutCtl.signal,
                logger: deps.logger,
            });
            if (asr.text) {
                attachmentNotes.push(`[语音消息 ${att.filename} 转写]: ${asr.text}`);
                if (att.url)
                    urlStatusMap.set(normalizeDownloadUrl(att.url), `（语音已转写：${asr.text}）`);
            }
            else {
                attachmentNotes.push(`[语音消息 ${att.filename}: ${asr.error || '未转写出文字'}]`);
            }
            continue;
        }
        if (att.category === 'video') {
            attachmentNotes.push(`[视频 ${att.filename} (${att.size} 字节), 本地路径: ${att.localPath}]`);
            if (att.url)
                urlStatusMap.set(normalizeDownloadUrl(att.url), `（视频已下载：${att.localPath}）`);
            continue;
        }
        const fileRes = await processInboundFileAttachment({
            ctx: deps.ctx,
            filename: att.filename,
            localPath: att.localPath,
            contentType: att.contentType,
            bytes: att.bytes,
        });
        if (fileRes.fileRef) {
            contentBlocks.push({ type: 'file', attachment: fileRes.fileRef });
        }
        if (fileRes.previewText) {
            attachmentNotes.push(`[文件 ${fileRes.filename} (${fileRes.summaryNote || '内容'}):]\n${fileRes.previewText}`);
        }
        else {
            attachmentNotes.push(`[文件 ${fileRes.filename} (${att.size} 字节), 本地路径: ${fileRes.localPath}]`);
        }
        if (att.url)
            urlStatusMap.set(normalizeDownloadUrl(att.url), `（文件已读取：${fileRes.filename}）`);
    }
    for (const failure of allFailures) {
        attachmentNotes.push(`[附件 ${failure.filename} 下载失败: ${failure.error}]`);
        if (failure.url)
            urlStatusMap.set(normalizeDownloadUrl(failure.url), `（附件下载失败：${failure.error}）`);
    }
    // Absorb contiguous plain-text follow-ups that arrived during preprocessing (attachment download / vision / ASR)
    const effectiveItems = [...items];
    if (options?.allowAbsorbPending && deps.takePendingPrefix) {
        const firstSender = effectiveItems[0]?.senderId;
        const isAdmin = (senderId) => deps.runtime.isAdministrator(senderId);
        const currentIsSingleAdmin = !!firstSender &&
            isAdmin(firstSender) &&
            effectiveItems.every((item) => item.senderId === firstSender);
        const currentHasAdmin = effectiveItems.some((item) => isAdmin(item.senderId));
        const mergeMixedGroup = scope === 'group' && deps.runtime.state.settings.chat.mergeMixedGroupAdmin;
        const absorbed = deps.takePendingPrefix(options.batchKey, (candidate) => canAbsorbPendingFollowup(candidate, {
            scope,
            currentIsSingleAdmin,
            ...(currentIsSingleAdmin ? { adminSenderId: firstSender } : {}),
            currentHasAdmin,
            mergeMixedGroup,
            isAdmin,
        }));
        if (absorbed.length > 0) {
            effectiveItems.push(...absorbed);
            const absorbedLast = effectiveItems[effectiveItems.length - 1];
            replyTarget = absorbedLast.replyTarget;
            record.replyTarget = replyTarget;
            for (const item of absorbed) {
                const person = deps.runtime.memory.observePerson({
                    appId: deps.runtime.appId,
                    scope,
                    openId: item.senderId,
                    rawName: item.senderName,
                    seenAt: item.receivedAt,
                });
                if (scope === 'group' && deps.runtime.appId) {
                    deps.runtime.memory.observeGroupMember({
                        appId: deps.runtime.appId,
                        groupOpenId: peerId,
                        memberOpenId: item.senderId,
                        personId: person.id,
                        displayName: person.displayName,
                        seenAt: item.receivedAt,
                    });
                }
                if (!speakerPersonIds.includes(person.id))
                    speakerPersonIds.push(person.id);
                personNameByOpenId.set(item.senderId, person.displayName);
            }
            await deps.runtime.state.observeConversation({
                appId: deps.runtime.appId,
                scope,
                peerId,
                title: label,
                active: true,
                seenAt: absorbedLast.receivedAt,
            }).catch(() => { });
        }
    }
    const latest = effectiveItems[effectiveItems.length - 1];
    // Format clean, natural message text without robotic prompt boilerplate
    const pendingProactive = deps.runtime.memory.listPendingProactiveMessages(convKey, 8);
    const lines = [];
    if (pendingProactive.length > 0) {
        const timeZone = deps.runtime.state.settings.life.timeZone || 'Asia/Shanghai';
        const fmtTime = (ts) => {
            try {
                return new Intl.DateTimeFormat('zh-CN', {
                    timeZone,
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                }).format(new Date(ts));
            }
            catch {
                return '';
            }
        };
        const itemsText = pendingProactive
            .map((p) => {
            const t = fmtTime(p.sentAt);
            return `- ${t ? `[${t}] ` : ''}你主动发过：${p.content}`;
        })
            .join('\n');
        lines.push(`（在你收到下面这条消息之前，你刚才主动给这里发过以下消息，对方接下来的回复很可能是针对这些内容说的：\n${itemsText}\n）`);
    }
    if (scope === 'group') {
        const excludeIds = new Set([
            ...effectiveItems.map((i) => i.msgId),
            ...pendingProactive.map((p) => `proactive-${p.id}`),
        ]);
        const recentContext = deps.history.format(peerId, excludeIds, 8);
        if (recentContext) {
            lines.push(`（刚才群里几句话：\n${recentContext}\n）`);
        }
        const anyMentioned = effectiveItems.some((i) => i.mentionedBot);
        const anyRepliedToBot = effectiveItems.some((i) => i.triggerReason === 'reply_to_bot');
        const anyNameCall = effectiveItems.some((i) => i.triggerReason === 'name_call');
        if (!anyMentioned && !anyRepliedToBot) {
            lines.push(anyNameCall
                ? '（群聊旁听：本轮没有 @ 你，只是文字里提到了你的名字。请结合上下文和你的「日常小习惯」自行判断是否真的在跟你说话、要不要接话；不需要接话就直接调用 chat_skip 安静看完，不要发任何文字。）'
                : '（群聊旁听：本轮没有 @ 你，也没有直接回复你。请结合上下文和你的「日常小习惯」自行判断是否需要接话；按习惯不该插嘴或不想接的话题，直接调用 chat_skip 安静看完，不要发任何文字。）');
        }
        if (effectiveItems.length > 1) {
            lines.push(`（刚才连续收到 ${effectiveItems.length} 条群消息；若需要回复，请结合上下文整体合并简短回复一次即可，不需要回复就直接调用 chat_skip，不要逐条点名回答或连发刷屏）`);
        }
    }
    for (const item of effectiveItems) {
        const who = personNameByOpenId.get(item.senderId) || item.senderName || item.senderId.slice(0, 6);
        if (item.quotedText) {
            const cleanedQuote = rewriteInlineAttachmentUrls(item.quotedText, urlStatusMap);
            lines.push(`[引用消息: ${cleanedQuote}]`);
        }
        const body = item.text.trim();
        if (scope === 'group') {
            lines.push(`${who}${item.mentionedBot ? ' (@你)' : item.mentionedOtherOnly ? ' (@别人)' : ''}: ${body || '(发了一个附件)'}`);
        }
        else if (body) {
            lines.push(body);
        }
    }
    if (forwardSummaries.length) {
        lines.push(...forwardSummaries.map((s) => `[合并转发记录]\n${rewriteInlineAttachmentUrls(s, urlStatusMap)}`));
    }
    if (hasUnexpandedNestedForward) {
        lines.push('[提示：该转发消息中包含更深一层嵌套的聊天记录/转发消息，QQ 开放平台服务端未下发该内层原文；如果需要查看最内层内容，可以让对方把内层聊天记录单独转发一次。]');
    }
    if (attachmentNotes.length) {
        lines.push(...attachmentNotes);
    }
    const finalText = lines.join('\n').trim() || '(收到一条消息)';
    contentBlocks.push({ type: 'text', text: finalText });
    const sources = effectiveItems.map((m) => ({
        senderId: m.senderId,
        messageId: m.msgId,
        text: m.text,
    }));
    const turnMeta = {
        conversationLabel: label,
        speakerPersonIds,
        queryText: effectiveItems.map((m) => m.text).filter(Boolean).join(' ').trim(),
        recentAttachmentPaths,
        sessionMessageCount,
    };
    const handle = deps.runtime.beginRequest(record.agent, sources, scope === 'group', turnMeta, timeoutCtl.signal);
    record.abortRequest = () => timeoutCtl.abort(new Error('会话被手动打断'));
    try {
        const userMessage = createUserMessage({
            content: contentBlocks,
            source: { kind: 'qq-inbound' },
        });
        record.agent.followup(userMessage);
        if (pendingProactive.length > 0) {
            deps.runtime.memory.markProactiveMessagesDelivered(pendingProactive.map((p) => p.id));
        }
        await record.agent.whenIdle();
        const assistantText = await deps.outbound.waitForTurnDelivery(record.sessionId);
        if (deps.runtime.disposed || deps.runtime.state.closed) {
            return;
        }
        const skipped = deps.runtime.isGroupSkipped(record.agent);
        if (!skipped && (assistantText || effectiveItems.some((i) => i.text.trim()))) {
            const userSummary = summarizeBatchUserText(effectiveItems, scope === 'group');
            deps.runtime.memory.recordTurn({
                conversationKey: convKey,
                conversationLabel: label,
                scope,
                peerId,
                speakerPersonIds,
                speakerName: personNameByOpenId.get(latest.senderId) || latest.senderName,
                userText: userSummary || '(多媒体消息)',
                assistantText,
                mood: deps.runtime.state.identity.mood,
                sourceSessionId: record.sessionId,
                occurredAt: Date.now(),
            });
            deps.runtime.distiller?.schedule(convKey);
        }
    }
    finally {
        clearTimeout(timeoutTimer);
        record.abortRequest = undefined;
        deps.runtime.endRequest(record.agent, handle);
    }
}
//# sourceMappingURL=inbound.js.map
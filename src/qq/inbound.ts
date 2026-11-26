import { join } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { createUserMessage, type ContentBlock } from '@deepseek-ai/dsh-llm';
import type { ImQQBotConfig } from '../config.ts';
import { splitRequestBatches, type RequestSource } from '../core/permissions.ts';
import type { CompanionRuntime } from '../core/runtime.ts';
import type { SessionManager } from '../core/session-manager.ts';
import type { SessionRotator } from '../core/session-rotator.ts';
import { qqConversationKey } from '../core/state.ts';
import type { Logger, QuotedAttachment, RawAttachment, ReplyTarget } from '../types.ts';
import type { InboundBatch, QueuedInboundMessage } from './batcher.ts';
import { isNaturalStopPhrase } from './commands.ts';
import { downloadAttachments } from './downloader.ts';
import { processInboundFileAttachment } from './file-reader.ts';
import { summarizeForwardedRaw } from './forwarded.ts';
import type { GroupHistoryStore } from './history-store.ts';
import type { OutboundCoordinator } from './outbound.ts';
import { transcribeInboundVoice } from './voice-asr.ts';
import { describeImageWithVision, loadImageAttachmentBlock, modelSupportsImage } from './vision.ts';

export interface InboundDeps {
  ctx: Context;
  config: ImQQBotConfig;
  runtime: CompanionRuntime;
  manager: SessionManager;
  rotator?: SessionRotator;
  outbound: OutboundCoordinator;
  history: GroupHistoryStore;
  sendQuickReply: (target: ReplyTarget, text: string) => Promise<void>;
  logger?: Logger;
}

function summarizeBatchUserText(items: readonly QueuedInboundMessage[], isGroup: boolean): string {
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

export async function processInboundBatch(batch: InboundBatch, deps: InboundDeps): Promise<void> {
  await deps.runtime.waitForMaintenance();

  const subBatches = splitRequestBatches(
    batch.items,
    (item) => item.senderId,
    (senderId) => deps.runtime.isAdministrator(senderId),
  );

  for (const items of subBatches) {
    if (!items.length) continue;
    await processSubBatch(items, batch.scope, batch.peerId, deps);
  }
}

async function processSubBatch(
  items: readonly QueuedInboundMessage[],
  scope: 'c2c' | 'group',
  peerId: string,
  deps: InboundDeps,
): Promise<void> {
  const last = items[items.length - 1]!;
  const replyTarget = last.replyTarget;
  const primarySenderId = last.senderId;
  const convKey = qqConversationKey(deps.runtime.appId, scope, peerId);

  const label =
    scope === 'c2c'
      ? (last.senderName && last.senderName !== primarySenderId ? `私聊 · ${last.senderName}` : `私聊 · ${peerId.slice(0, 8)}`)
      : `群聊 · ${peerId.slice(0, 8)}`;

  await deps.runtime.state.observeConversation({
    appId: deps.runtime.appId,
    scope,
    peerId,
    title: label,
    active: true,
    seenAt: last.receivedAt,
  }).catch(() => {});

  const speakerPersonIds: string[] = [];
  const personNameByOpenId = new Map<string, string>();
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
    if (!speakerPersonIds.includes(person.id)) speakerPersonIds.push(person.id);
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

  // Gather inbound, quoted, and forwarded attachments
  const rawAttachments: Array<RawAttachment | QuotedAttachment> = [];
  const forwardSummaries: string[] = [];
  for (const item of items) {
    rawAttachments.push(...item.attachments);
    if (item.quotedAttachments?.length) {
      rawAttachments.push(...item.quotedAttachments);
    }
    const fwd = summarizeForwardedRaw(item.rawPayload);
    if (fwd) {
      forwardSummaries.push(fwd.textSummary);
      for (const img of fwd.imageUrls.slice(0, 4)) {
        rawAttachments.push({
          content_type: 'image/jpeg',
          filename: img.filename,
          size: 0,
          url: img.url,
        });
      }
    }
  }

  const mediaDir = join(deps.runtime.dataDir, 'qq-media');
  const maxBytes = Math.max(1, deps.config.media.maxMB) * 1024 * 1024;
  const downloadResult = await downloadAttachments(rawAttachments, mediaDir, {
    maxBytes,
    timeoutMs: 20_000,
    signal: timeoutCtl.signal,
    logger: deps.logger,
  });

  const recentAttachmentPaths = downloadResult.items.map((a) => a.localPath);
  if (recentAttachmentPaths.length) {
    deps.runtime.noteAttachments(record.agent, recentAttachmentPaths);
  }

  const effectiveRoute = deps.manager.currentModel(record) ?? deps.manager.getEffectiveModel(scope, peerId);
  const nativeImageReady = await modelSupportsImage(deps.ctx, effectiveRoute?.provider, effectiveRoute?.model, timeoutCtl.signal);

  const contentBlocks: ContentBlock[] = [];
  const attachmentNotes: string[] = [];
  let mimoKeyPromise: Promise<string | undefined> | undefined;
  const getMimoKey = () => {
    if (!mimoKeyPromise) {
      mimoKeyPromise = deps.runtime.resolveApiKey('mimo').catch(() => undefined);
    }
    return mimoKeyPromise;
  };

  for (const att of downloadResult.items) {
    if (att.category === 'image') {
      let attachedNative = false;
      if (nativeImageReady) {
        const imgRes = await loadImageAttachmentBlock(deps.ctx, att.localPath, att.filename);
        if (imgRes.block) {
          contentBlocks.push(imgRes.block);
          attachedNative = true;
          attachmentNotes.push(`[图片 ${att.filename}，本地路径: ${att.localPath}]`);
        }
      }
      if (!attachedNative) {
        if (deps.config.vision.enabled) {
          const vision = await describeImageWithVision({
            ctx: deps.ctx,
            visionConfig: deps.config.vision,
            imagePath: att.localPath,
            resolveVisionRoute: (explicit) => deps.manager.modelResolver.resolveVisionRoute(explicit),
            signal: timeoutCtl.signal,
            logger: deps.logger,
          });
          if (vision.ok && vision.description) {
            attachmentNotes.push(`[图片 ${att.filename} 画面内容: ${vision.description}（本地路径: ${att.localPath}）]`);
            continue;
          }
          attachmentNotes.push(`[图片 ${att.filename}（本地路径: ${att.localPath}，暂无法直接识别：${vision.error || '识图未响应'}）]`);
        } else {
          attachmentNotes.push(`[图片 ${att.filename}（本地路径: ${att.localPath}，当前模型不支持看图且未开启辅助识图）]`);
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
      } else {
        attachmentNotes.push(`[语音消息 ${att.filename}: ${asr.error || '未转写出文字'}]`);
      }
      continue;
    }

    if (att.category === 'video') {
      attachmentNotes.push(`[视频 ${att.filename} (${att.size} 字节), 本地路径: ${att.localPath}]`);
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
    } else {
      attachmentNotes.push(`[文件 ${fileRes.filename} (${att.size} 字节), 本地路径: ${fileRes.localPath}]`);
    }
  }

  for (const failure of downloadResult.failures) {
    attachmentNotes.push(`[附件 ${failure.filename} 下载失败: ${failure.error}]`);
  }

  // Format clean, natural message text without robotic prompt boilerplate
  const lines: string[] = [];
  if (scope === 'group') {
    const excludeIds = new Set(items.map((i) => i.msgId));
    const recentContext = deps.history.format(peerId, excludeIds, 8);
    if (recentContext) {
      lines.push(`（刚才群里几句话：\n${recentContext}\n）`);
    }
  }

  for (const item of items) {
    const who = personNameByOpenId.get(item.senderId) || item.senderName || item.senderId.slice(0, 6);
    if (item.quotedText) {
      lines.push(`[引用消息: ${item.quotedText}]`);
    }
    const body = item.text.trim();
    if (scope === 'group') {
      lines.push(`${who}: ${body || '(发了一个附件)'}`);
    } else if (body) {
      lines.push(body);
    }
  }

  if (forwardSummaries.length) {
    lines.push(...forwardSummaries.map((s) => `[合并转发记录]\n${s}`));
  }
  if (attachmentNotes.length) {
    lines.push(...attachmentNotes);
  }

  const finalText = lines.join('\n').trim() || '(收到一条消息)';
  contentBlocks.push({ type: 'text', text: finalText });

  const sources: RequestSource[] = items.map((m) => ({
    senderId: m.senderId,
    messageId: m.msgId,
    text: m.text,
  }));

  const turnMeta = {
    conversationLabel: label,
    speakerPersonIds,
    queryText: items.map((m) => m.text).filter(Boolean).join(' ').trim(),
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
    await record.agent.whenIdle();
    const assistantText = await deps.outbound.waitForTurnDelivery(record.sessionId);

    const skipped = deps.runtime.isGroupSkipped(record.agent);
    if (!skipped && (assistantText || items.some((i) => i.text.trim()))) {
      const userSummary = summarizeBatchUserText(items, scope === 'group');
      deps.runtime.memory.recordTurn({
        conversationKey: convKey,
        conversationLabel: label,
        scope,
        peerId,
        speakerPersonIds,
        speakerName: personNameByOpenId.get(primarySenderId) || last.senderName,
        userText: userSummary || '(多媒体消息)',
        assistantText,
        mood: deps.runtime.state.identity.mood,
        sourceSessionId: record.sessionId,
        occurredAt: Date.now(),
      });
      deps.runtime.distiller?.schedule(convKey);
    }
  } finally {
    clearTimeout(timeoutTimer);
    record.abortRequest = undefined;
    deps.runtime.endRequest(record.agent, handle);
  }
}

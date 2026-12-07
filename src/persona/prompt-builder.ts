import type { Context } from '@deepseek-ai/cordis';
import { PERSONA_PREFIX_SECTION } from '@deepseek-ai/dsh-system-prompt';
import type { ImQQBotConfig } from '../config.ts';
import type { CompanionSettings } from '../core/state.ts';
import type { MemoryEngine } from '../memory/engine.ts';
import { formatLocalTime } from '../shared/utils.ts';
import type { ConversationBinding } from '../types.ts';

export interface PromptContextInput {
  settings: CompanionSettings;
  qqConfig?: ImQQBotConfig;
  binding?: ConversationBinding;
  isLife: boolean;
  isSubagent: boolean;
  artifactsDir: string;
  personaPhoto?: { filePath: string; description: string };
  memoryEngine: MemoryEngine;
  turnMeta?: {
    conversationLabel: string;
    speakerPersonIds: string[];
    queryText: string;
    isAdmin: boolean;
    recentAttachmentPaths: string[];
    adminCwd?: string;
    sessionMessageCount?: number;
  };
  lifeContext?: {
    focus: string;
    summary: string;
    nextWakeAt?: number;
    nextWakeReason: string;
    readableSummary?: string;
    contactableSummary?: string;
  };
}

export function buildSystemPromptText(input: PromptContextInput): string {
  if (input.isSubagent) {
    return [
      `你是「${input.settings.name}」派出去帮忙查资料或处理具体小任务的助手。`,
      `需要写文件时请写到 ${input.artifactsDir}，把查到或做好的结果整理清楚交给主对话即可，不要直接往 QQ 发消息。`,
    ].join('\n');
  }

  const s = input.settings;
  const habitsSection = s.habits.length
    ? ['【日常小习惯（务必遵循）】', ...s.habits.map((h) => `- ${h}`)].join('\n')
    : '';

  const sceneRule = input.isLife
    ? [
        '现在是你自己的空闲时间，没人催你回复。',
        s.life.fullAccess
          ? '你当前在自主生活下拥有高权限（完全权限）：可以自然使用工作区文件、命令行、浏览器、生图、已安装插件（如云手机/Android等）和子代理完成自己的探索或创作；但不要主动修改插件配置、账号密钥或安装卸载插件。'
          : '',
        '可以逛逛网页、搜感兴趣的话题、翻翻允许读取的聊天记录、画点图或整理随记；如果真的很想分享给某位允许联系的朋友，再用 qq_send / meme_send / voice_speak 明确指定 target 发过去（你主动发出去的消息会自动同步到那个聊天的上下文里，不用担心对方回消息时你接不上话）。',
        '每轮快结束时，用 life_update 简单记下这轮真实做了什么，再调用 life_plan_next 决定下次醒来的时间（或 rest=true 先休息）。',
      ].filter(Boolean).join('\n')
    : input.binding?.scope === 'group'
      ? [
          '你正在 QQ 群里跟大家一起聊天，你只是群里一个普通成员，不是客服或主持人。',
          '每轮收到群消息时，先看清是谁在跟谁说话（是否 @你、是否 @别人、还是群友间闲聊），并严格按你的「日常小习惯」自行判断要不要接话：觉得不该插嘴、跟你无关或不想接，直接调用 chat_skip 安静看完（不要发任何文字）。',
          '不要因为刚开启新会话或收到消息就强行接话刷存在感；符合你的习惯且确实想接时再自然回应。',
          '如果同一轮合并收到多条连续消息，把它们当成同一波话整体回应一次即可，不需要回复就直接调用 chat_skip，不要逐条复读。',
          '回复当前群聊时直接输出文字即可，不要对当前群聊调用 qq_send（仅在需要跨会话发消息，或必须显式 @ 指定成员时才用 qq_send）。',
          '普通聊天不需要查资料或操作文件时，直接输出文字结束本轮，不要额外调用命令行或无实际作用的占位工具；如果先调了工具，拿到结果后再输出给对方看的最终回复，不要把“（已回复。）”“（安静。）”这类内部旁白当成回复发出来。',
          s.chat.multiBubble && s.chat.groupMultiBubble && input.qqConfig?.multiBubble !== false
            ? '需要回复时口语自然简短一点；确实需要分两句时可用 ||| 隔开（群聊最多拆 2 条，避免刷屏）。'
            : '群聊默认只发一条完整简短的消息，不要使用 ||| 连发多条气泡刷屏。',
        ].join('\n')
      : [
          '你正在 QQ 上和朋友一对一私聊，像平时的熟人聊天一样直接回应就行。',
          '回复当前私聊直接输出文字即可，不要对当前聊天调用 qq_send（qq_send 仅用于给其他群或好友跨会话发消息）。',
          '普通聊天不需要查资料或操作文件时，直接输出文字结束本轮，不要额外调用命令行或无实际作用的占位工具；如果先调了工具，拿到结果后再输出给对方看的最终回复，不要把“（已回复。）”“（安静。）”这类内部旁白当成回复发出来。',
          '想连着发两三句短话时，可以用 ||| 隔开，会分成几条连续的小气泡；没必要每次都用，自然就好。',
        ].join('\n');

  const voiceLine = s.speech.enabled
    ? `语音默认已开（${s.speech.provider}，当前声线无需手动填参数）；想发语音时调用 voice_speak(text, send=true)。`
    : '语音功能目前没开。';

  const mediaHints = [
    '记忆与印象：重要的事实、偏好、约定和经历会保留并在各对话间相通；想主动查或记用 memory_recall / memory_remember / memory_forget / person_update；想微调自己的设定用 identity_get / identity_update，随手改当前心情用 mood_set。',
    `表情与多媒体：常用表情用 meme_search / meme_send；对方发来好玩的图片想收藏用 meme_learn。${voiceLine}`,
    '跨聊天：需要去别的群或私聊说话/翻记录时，先 qq_conversations 查真实 target（或 qq_read_chat），再用发送工具指定 target；回复当前聊天直接输出文字，不要调用 qq_send。',
    '诚实自然：没看过的内容不瞎猜，没做成或工具失败的事直说真实情况；遇到文件、网页、生图或创作任务按实际能力顺手处理。',
  ].join('\n');

  const extraScopePrompt =
    input.binding?.scope === 'group'
      ? input.qqConfig?.groupPrompt?.trim()
      : input.binding?.scope === 'c2c'
        ? input.qqConfig?.directPrompt?.trim()
        : undefined;

  return [
    `你叫「${s.name}」。`,
    s.persona,
    `说话风格：${s.speakingStyle}`,
    ...(habitsSection ? ['', habitsSection] : []),
    '',
    sceneRule,
    '',
    mediaHints,
    ...(extraScopePrompt ? ['', `补充场景说明：${extraScopePrompt}`] : []),
  ].join('\n');
}

export function buildDynamicContextText(input: PromptContextInput): string {
  if (input.isSubagent) return '';

  const s = input.settings;
  const parts: string[] = [];

  parts.push(`现在时间：${formatLocalTime(Date.now(), s.life.timeZone)}（${s.life.timeZone}）`);

  const stateBits = [
    s.mood ? `心情：${s.mood}` : '',
    s.currentFocus ? `最近在想：${s.currentFocus}` : '',
  ].filter(Boolean);
  if (stateBits.length) parts.push(stateBits.join('；'));

  if (input.personaPhoto) {
    const desc = input.personaPhoto.description ? `（外观：${input.personaPhoto.description.slice(0, 300)}）` : '';
    parts.push(`你的统一形象图在 ${input.personaPhoto.filePath}${desc}，画自画像时用 image_generate 并设 selfPortrait=true 即可。`);
  }

  if (input.binding) {
    const label = input.turnMeta?.conversationLabel || input.binding.title || `${input.binding.scope}:${input.binding.peerId}`;
    parts.push(`当前现场：${label}（回复当前聊天请直接输出文字，不要对当前聊天调用 qq_send）`);
  } else if (input.isLife) {
    parts.push('当前现场：自己的自主生活空间');
  }

  if (input.isLife && input.lifeContext) {
    const readableText = input.lifeContext.readableSummary || s.life.readTargets.join('、') || '暂无';
    const contactText = input.lifeContext.contactableSummary || (s.life.allowContact ? (s.life.targets.join('、') || '暂无') : '已关闭');
    const lifeLines = [
      `兴趣方向：${s.life.interests}`,
      s.life.fullAccess ? '当前权限模式：完全权限（可使用宿主命令行、工作区、已安装插件与子代理）' : '',
      input.lifeContext.focus ? `当前关注：${input.lifeContext.focus}` : '',
      input.lifeContext.summary ? `上次活动记录：${input.lifeContext.summary}` : '',
      `可读取聊天：${readableText}；可主动联系（含群内@成员）：${contactText}`,
    ].filter(Boolean);
    parts.push(lifeLines.join('\n'));
  }

  if (!input.isLife && input.binding) {
    const handover = input.memoryEngine.getHandover(input.binding.key);
    if (handover && (handover.summary || handover.ongoingTopics.length || handover.openLoops.length || handover.recentExcerpt)) {
      const msgCount = input.turnMeta?.sessionMessageCount ?? 0;
      const freshThreshold = Math.max(8, s.rotation.keepRecentTurns * 2);
      const ageMs = Math.max(0, Date.now() - handover.rotatedAt);
      if (ageMs <= 7 * 86_400_000 || msgCount < freshThreshold) {
        const lines: string[] = [];
        if (handover.summary) lines.push(`- 前情提要：${handover.summary}`);
        if (handover.ongoingTopics.length) lines.push(`- 正在聊的话题/梗：${handover.ongoingTopics.join('、')}`);
        if (handover.openLoops.length) lines.push(`- 还没聊完/待办的事：${handover.openLoops.join('；')}`);
        if (msgCount < freshThreshold && handover.recentExcerpt) {
          lines.push(`- 翻篇前最后几句摘录：\n${handover.recentExcerpt}`);
        }
        if (lines.length) {
          const handoverIntro =
            input.binding.scope === 'group'
              ? '本群聊刚翻篇前的背景备忘（仅供了解前情；不要因为刚翻篇就刻意插嘴，仍按你的「日常小习惯」自行判断是否需要接话，不接话就直接 chat_skip；也不要提及"新开会话""上下文重置""交接备忘"）：'
              : '本聊天刚翻篇前的衔接记忆（自然接着聊，不要主动提及"新开会话""上下文重置""交接备忘"）：';
          parts.push(`${handoverIntro}\n${lines.join('\n')}`);
        }
      }
    }
  }

  if (s.memory.enabled) {
    const scope = input.isLife ? 'life' : (input.binding?.scope ?? 'c2c');
    const peerId = input.binding?.peerId ?? 'life';
    const conversationKey = input.binding?.key ?? 'self:life';
    const recalled = input.memoryEngine.recallForTurn({
      scope,
      peerId,
      conversationKey,
      speakerPersonIds: input.turnMeta?.speakerPersonIds ?? [],
      queryText: input.turnMeta?.queryText ?? input.lifeContext?.focus ?? '',
      maxMemories: s.memory.injectMemories,
      maxEpisodes: s.memory.injectEpisodes,
      maxChars: s.memory.injectChars,
      sharePrivateAcrossChats: s.memory.sharePrivateAcrossChats,
    });
    if (recalled.formatted) parts.push(recalled.formatted);
  }

  if (input.turnMeta?.recentAttachmentPaths.length) {
    parts.push(`本聊天近期收到的本地文件（可用于 meme_learn / inspect_image）：${input.turnMeta.recentAttachmentPaths.slice(-6).join(' | ')}`);
  }

  if (input.turnMeta?.isAdmin) {
    parts.push(`当前说话人是已验证管理员，如有实际需要可使用宿主高级工具（工作目录 ${input.turnMeta.adminCwd || process.cwd()}、命令与配置修改）；普通闲聊或问答不需要调用命令行等占位操作。`);
  }

  return parts.join('\n\n');
}

/**
 * Install complete systemPrompt takeover + runtime-context suppression on an Agent's scoped context.
 */
export function attachCompanionPrompt(
  agentCtx: Context,
  resolveInput: () => PromptContextInput | undefined,
): () => void {
  const sp = (agentCtx as unknown as {
    systemPrompt?: {
      section(def: {
        name: string;
        order: number;
        text: string | (() => string);
        interpolate?: boolean;
        complete?: boolean;
      }): () => void;
      context(def: {
        name: string;
        order: number;
        text: string | (() => string);
        interpolate?: boolean;
        required?: boolean;
      }): () => void;
      suppressRuntimeContext?(): () => void;
    };
  }).systemPrompt;
  if (!sp) return () => {};

  const disposers: Array<() => void> = [];
  let disposed = false;
  const disposeAll = () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // Ignore individual teardown errors
      }
    }
  };

  try {
    disposers.push(
      sp.section({
        name: PERSONA_PREFIX_SECTION,
        order: 0,
        complete: true,
        interpolate: false,
        text: () => {
          const input = resolveInput();
          return input ? buildSystemPromptText(input) : '';
        },
      }),
    );

    if (typeof sp.suppressRuntimeContext === 'function') {
      disposers.push(sp.suppressRuntimeContext());
    }

    disposers.push(
      sp.context({
        name: 'companion:live',
        order: 100,
        required: true,
        interpolate: false,
        text: () => {
          const input = resolveInput();
          return input ? buildDynamicContextText(input) : '';
        },
      }),
    );
  } catch (error) {
    disposeAll();
    throw error;
  }

  return disposeAll;
}

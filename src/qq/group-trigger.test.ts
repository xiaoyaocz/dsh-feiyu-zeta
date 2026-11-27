import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../core/state.ts';
import { evaluateGroupTrigger, matchesBotName } from './group-trigger.ts';
import { GroupHistoryStore } from './history-store.ts';
import { OutboundBuffer, stripBubbleDelimiters } from './outbound-buffer.ts';

describe('qq/group-trigger & restraint controls', () => {
  it('defaults to habit-driven smart_all group mode and single-bubble group replies', () => {
    const defaults = defaultSettings();
    expect(defaults.chat.groupReplyMode).toBe('smart_all');
    expect(defaults.chat.groupMultiBubble).toBe(false);
  });
  it('matches CJK and ASCII bot names/aliases without single-char false positives', () => {
    expect(matchesBotName('大肥鱼你在吗', '大肥鱼')).toBe(true);
    expect(matchesBotName('问一下小鲸鱼怎么看', '大肥鱼', ['小鲸鱼'])).toBe(true);
    expect(matchesBotName('hey zeta, check this', '大肥鱼', ['zeta'])).toBe(true);
    expect(matchesBotName('alphabetaze is not calling', '大肥鱼', ['zeta'])).toBe(false);
    expect(matchesBotName('哈哈哈哈', '大肥鱼', ['鱼'])).toBe(false);
    expect(matchesBotName('今天吃条鱼吧', '大肥鱼')).toBe(false);
  });

  it('evaluates group triggers across mention_or_name, mention_only, and smart_all modes', () => {
    // 1. Default mention_or_name ignores bystander chatter, @others, and unrelated text
    expect(
      evaluateGroupTrigger({
        mode: 'mention_or_name',
        mentionedBot: false,
        mentionedOtherOnly: false,
        repliedToBot: false,
        text: '今晚吃火锅还是烧烤？',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: false, triggerReason: 'ignored' });

    // Even if mentioning someone else AND typing a substring, @other takes precedence over name call
    expect(
      evaluateGroupTrigger({
        mode: 'mention_or_name',
        mentionedBot: false,
        mentionedOtherOnly: true,
        repliedToBot: false,
        text: '@张三 大肥鱼刚才发了张图',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: false, triggerReason: 'ignored' });

    // @bot triggers mention
    expect(
      evaluateGroupTrigger({
        mode: 'mention_or_name',
        mentionedBot: true,
        mentionedOtherOnly: false,
        repliedToBot: false,
        text: '早',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: true, triggerReason: 'mention' });

    // Direct reply to bot triggers reply_to_bot
    expect(
      evaluateGroupTrigger({
        mode: 'mention_or_name',
        mentionedBot: false,
        mentionedOtherOnly: false,
        repliedToBot: true,
        text: '对呀就是这样',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: true, triggerReason: 'reply_to_bot' });

    // Name call triggers name_call
    expect(
      evaluateGroupTrigger({
        mode: 'mention_or_name',
        mentionedBot: false,
        mentionedOtherOnly: false,
        repliedToBot: false,
        text: '大肥鱼帮我看一下这个报错',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: true, triggerReason: 'name_call' });

    // 2. mention_only ignores reply_to_bot and name_call, only accepts @bot
    expect(
      evaluateGroupTrigger({
        mode: 'mention_only',
        mentionedBot: false,
        mentionedOtherOnly: false,
        repliedToBot: true,
        text: '大肥鱼',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: false, triggerReason: 'ignored' });

    // 3. smart_all passes bystander chatter through tagged as bystander
    expect(
      evaluateGroupTrigger({
        mode: 'smart_all',
        mentionedBot: false,
        mentionedOtherOnly: false,
        repliedToBot: false,
        text: '群友随便聊聊',
        botName: '大肥鱼',
      }),
    ).toEqual({ shouldProcess: true, triggerReason: 'bystander' });
  });

  it('detects replies to bot messages via msgId, refIdx, or quoted text', () => {
    const store = new GroupHistoryStore(12);
    store.push('g1', {
      msgId: 'user-msg-1',
      senderId: 'u1',
      senderName: '张三',
      content: '今天吃什么好',
      timestamp: 1000,
      mentionedBot: false,
      refIdx: 'idx-u1',
    });
    store.push('g1', {
      msgId: 'bot-msg-99',
      senderId: 'bot',
      senderName: '大肥鱼',
      content: '建议试试黄焖鸡米饭配冰可乐',
      timestamp: 2000,
      mentionedBot: false,
      isBot: true,
      refIdx: 'idx-bot-99',
    });

    expect(store.isReplyToBot('g1', { refMsgId: 'bot-msg-99' })).toBe(true);
    expect(store.isReplyToBot('g1', { refMsgIdx: 'idx-bot-99' })).toBe(true);
    expect(store.isReplyToBot('g1', { quotedText: '黄焖鸡米饭配冰可乐' })).toBe(true);

    expect(store.isReplyToBot('g1', { refMsgId: 'user-msg-1', refMsgIdx: 'idx-u1', quotedText: '今天吃什么好' })).toBe(false);
  });

  it('strips ||| bubble delimiters when multi-bubble is disabled while preserving code fences', () => {
    expect(stripBubbleDelimiters('第一句 ||| 第二句 ||| 第三句')).toBe('第一句\n第二句\n第三句');
    expect(stripBubbleDelimiters('说明一下：\n```ts\nconst ok = a ||| b;\n```\n收到啦 ||| 好耶')).toBe(
      '说明一下：\n```ts\nconst ok = a ||| b;\n```\n收到啦\n好耶',
    );

    const buf = new OutboundBuffer();
    buf.push('收到了|||我安静待着');
    expect(buf.drain(false)).toEqual(['收到了\n我安静待着']);

    buf.push('第一条|||第二条|||第三条');
    expect(buf.drain(true, 2)).toEqual(['第一条', '第二条\n第三条']);
  });
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultSettings } from '../core/state.ts';
import { MemoryEngine } from '../memory/engine.ts';
import { attachCompanionPrompt, buildDynamicContextText, buildSystemPromptText, type PromptContextInput } from './prompt-builder.ts';

const tempDirs: string[] = [];

function createTempMemory(): MemoryEngine {
  const dir = mkdtempSync(join(tmpdir(), 'feiyu-prompt-test-'));
  tempDirs.push(dir);
  return new MemoryEngine(join(dir, 'companion.db'));
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('persona/prompt-builder', () => {
  it('builds a natural, AI-boilerplate-free system prompt for group and private QQ chats', () => {
    const memory = createTempMemory();
    const settings = defaultSettings();

    const groupPrompt = buildSystemPromptText({
      settings,
      binding: { key: 'qq:app:group:g1', appId: 'app', scope: 'group', peerId: 'g1', sessionId: 's1' },
      isLife: false,
      isSubagent: false,
      artifactsDir: '/tmp/artifacts',
      memoryEngine: memory,
    });

    expect(groupPrompt).toContain(settings.name);
    expect(groupPrompt).toContain('【日常小习惯（务必遵循）】');
    expect(groupPrompt).toContain('按你的「日常小习惯」自行判断');
    expect(groupPrompt).toContain('chat_skip');
    expect(groupPrompt).toContain('多条连续消息');
    expect(groupPrompt).toContain('整体回应一次');
    expect(groupPrompt).toContain('|||');
    expect(groupPrompt).toContain('不要使用 ||| 连发多条气泡');
    expect(groupPrompt).toContain('不要对当前群聊调用 qq_send');
    expect(groupPrompt).toContain('不要额外调用命令行或无实际作用的占位工具');
    expect(groupPrompt).not.toMatch(/DeepSeek Harness|software engineering|bash|tool call conventions/i);

    const multiBubbleSettings = defaultSettings();
    multiBubbleSettings.chat.groupMultiBubble = true;
    const multiGroupPrompt = buildSystemPromptText({
      settings: multiBubbleSettings,
      binding: { key: 'qq:app:group:g1', appId: 'app', scope: 'group', peerId: 'g1', sessionId: 's1' },
      isLife: false,
      isSubagent: false,
      artifactsDir: '/tmp/artifacts',
      memoryEngine: memory,
    });
    expect(multiGroupPrompt).toContain('最多拆 2 条');

    const directPrompt = buildSystemPromptText({
      settings,
      binding: { key: 'qq:app:c2c:u1', appId: 'app', scope: 'c2c', peerId: 'u1', sessionId: 's2' },
      isLife: false,
      isSubagent: false,
      artifactsDir: '/tmp/artifacts',
      memoryEngine: memory,
    });
    expect(directPrompt).toContain('一对一私聊');
    expect(directPrompt).toContain('不要对当前聊天调用 qq_send');
    expect(directPrompt).toContain('不要额外调用命令行或无实际作用的占位工具');
    expect(directPrompt).not.toContain('chat_skip');

    memory.saveHandover({
      conversationKey: 'qq:app:group:g1',
      conversationLabel: '测试群',
      scope: 'group',
      peerId: 'g1',
      summary: '刚才群友在聊午饭吃什么',
      ongoingTopics: ['午饭'],
      openLoops: [],
      recentExcerpt: '- 阿哲: 中午吃面吗',
      reason: 'scheduled_interval',
      messageCount: 10,
      tokenCount: 500,
      rotatedAt: Date.now(),
    });
    const groupDynamic = buildDynamicContextText({
      settings,
      binding: { key: 'qq:app:group:g1', appId: 'app', scope: 'group', peerId: 'g1', sessionId: 's1' },
      isLife: false,
      isSubagent: false,
      artifactsDir: '/tmp/artifacts',
      memoryEngine: memory,
    });
    expect(groupDynamic).toContain('不要因为刚翻篇就刻意插嘴');
    expect(groupDynamic).toContain('chat_skip');
    expect(groupDynamic).toContain('不要对当前聊天调用 qq_send');
    expect(groupDynamic).not.toContain('target: group:');

    memory.close();
  });

  it('registers complete systemPrompt section takeover, suppresses runtime context, and marks live context required', () => {
    const memory = createTempMemory();
    const person = memory.observePerson({ appId: 'app', scope: 'c2c', openId: 'u1', rawName: '阿哲' });
    memory.addMemory({
      kind: 'preference',
      content: '阿哲平时最喜欢喝冰美式和乌龙茶',
      subjectPersonId: person.id,
      audience: 'shared',
      importance: 5,
    });

    const recordedSections: Array<Record<string, unknown>> = [];
    const recordedContexts: Array<Record<string, unknown>> = [];
    let suppressed = false;

    let disposeCount = 0;
    const fakeCtx = {
      systemPrompt: {
        section(def: Record<string, unknown>) {
          recordedSections.push(def);
          return () => {
            disposeCount += 1;
          };
        },
        context(def: Record<string, unknown>) {
          recordedContexts.push(def);
          return () => {
            disposeCount += 1;
          };
        },
        suppressRuntimeContext() {
          suppressed = true;
          return () => {
            disposeCount += 1;
          };
        },
      },
    };

    const input: PromptContextInput = {
      settings: defaultSettings(),
      binding: { key: 'qq:app:c2c:u1', appId: 'app', scope: 'c2c', peerId: 'u1', sessionId: 's1', title: '私聊·阿哲' },
      isLife: false,
      isSubagent: false,
      artifactsDir: '/tmp/artifacts',
      memoryEngine: memory,
      turnMeta: {
        conversationLabel: '私聊·阿哲',
        speakerPersonIds: [person.id],
        queryText: '晚上想喝乌龙茶',
        isAdmin: false,
        recentAttachmentPaths: ['/tmp/photo.png'],
      },
    };

    let activeInput: PromptContextInput | undefined = input;
    const dispose = attachCompanionPrompt(fakeCtx as never, () => activeInput);

    expect(suppressed).toBe(true);
    expect(recordedSections[0]?.name).toBe('deployment:persona-prefix');
    expect(recordedSections[0]?.complete).toBe(true);
    expect(recordedContexts[0]?.name).toBe('companion:live');
    expect(recordedContexts[0]?.required).toBe(true);

    const sectionTextFn = recordedSections[0]?.text as () => string;
    const contextTextFn = recordedContexts[0]?.text as () => string;
    expect(sectionTextFn()).toContain(input.settings.name);
    expect(contextTextFn()).toContain('冰美式和乌龙茶');

    activeInput = undefined;
    expect(sectionTextFn()).toBe('');
    expect(contextTextFn()).toBe('');

    dispose();
    dispose();
    expect(disposeCount).toBe(3);

    const dynamic = buildDynamicContextText(input);
    expect(dynamic).toContain('冰美式和乌龙茶');
    expect(dynamic).toContain('/tmp/photo.png');

    memory.close();
  });
});

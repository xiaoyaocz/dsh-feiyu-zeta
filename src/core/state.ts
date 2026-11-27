import { createHash } from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import { defineDomain, domainTable, type Domain } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import type { ConversationBinding, ConversationRecord, SpeechSettings } from '../types.ts';
import { DEFAULT_IDENTITY, type IdentityProfile } from '../persona/defaults.ts';
import { mergeSettingsPatch } from '../shared/settings-patch.ts';

const targetPattern = z.string().regex(/^(c2c|group):[^\s:]+$/).max(240);
const contactTargetPattern = z.string().regex(/^(?:c2c:[^\s:@]+|group:[^\s:@]+(?:@[^\s:@]+)?)$/).max(320);
const speechProviderSchema = z.object({
  model: z.string().min(1).max(160),
  voice: z.string().min(1).max(240),
  speed: z.number().min(0.5).max(2),
  emotion: z.string().max(80).optional(),
}).strict();

export const identityProfileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  persona: z.string().trim().min(1).max(16000),
  speakingStyle: z.string().trim().min(1).max(4000),
  habits: z.array(z.string().trim().min(1).max(300)).max(30),
  mood: z.string().trim().max(300),
  currentFocus: z.string().trim().max(500),
}).strict();

const identityChangeSchema = z.object({
  revision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1).max(500),
  createdAt: z.string(),
  sourceSessionId: z.string().optional(),
  before: identityProfileSchema,
  after: identityProfileSchema,
}).strict();

const identityRecordSchema = z.object({
  current: identityProfileSchema,
  revision: z.number().int().nonnegative(),
  updatedAt: z.string(),
  history: z.array(identityChangeSchema).max(30),
}).strict();

export type IdentityRecord = z.infer<typeof identityRecordSchema>;
export type IdentityView = IdentityProfile & Omit<IdentityRecord, 'current'>;

export const identityUpdateSchema = z.object({
  expected_revision: z.number().int().nonnegative(),
  reason: z.string().trim().min(1).max(500),
  name: identityProfileSchema.shape.name.optional(),
  persona: identityProfileSchema.shape.persona.optional(),
  speakingStyle: identityProfileSchema.shape.speakingStyle.optional(),
  habits: identityProfileSchema.shape.habits.optional(),
  mood: identityProfileSchema.shape.mood.optional(),
  currentFocus: identityProfileSchema.shape.currentFocus.optional(),
}).strict().refine(
  (v) =>
    v.name !== undefined ||
    v.persona !== undefined ||
    v.speakingStyle !== undefined ||
    v.habits !== undefined ||
    v.mood !== undefined ||
    v.currentFocus !== undefined,
  '至少提供名称、人设、说话风格、习惯、心情或当前关注中的一项',
);
export type IdentityUpdate = z.infer<typeof identityUpdateSchema>;

export const settingsSchema = z.object({
  name: z.string().trim().min(1).max(80).default(DEFAULT_IDENTITY.name),
  persona: z.string().trim().min(1).max(16000).default(DEFAULT_IDENTITY.persona),
  speakingStyle: z.string().trim().min(1).max(4000).default(DEFAULT_IDENTITY.speakingStyle),
  habits: z.array(z.string().trim().min(1).max(300)).max(30).default([...DEFAULT_IDENTITY.habits]),
  mood: z.string().trim().max(300).default(DEFAULT_IDENTITY.mood),
  currentFocus: z.string().trim().max(500).default(DEFAULT_IDENTITY.currentFocus),
  security: z.object({
    administrators: z.array(z.string().trim().min(1).max(240)).max(100).default([]),
    defaultPermissionMode: z.enum(['danger-full-access', 'workspace-write', 'read-only']).default('danger-full-access'),
  }).strict().default({ administrators: [], defaultPermissionMode: 'danger-full-access' }),
  chat: z.object({
    c2cWaitMs: z.number().int().min(0).max(15000).default(1500),
    c2cMaxWaitMs: z.number().int().min(500).max(30000).default(5000),
    groupWaitMs: z.number().int().min(0).max(15000).default(2500),
    groupMentionWaitMs: z.number().int().min(0).max(15000).default(1500),
    groupMaxWaitMs: z.number().int().min(500).max(30000).default(8000),
    mergeMixedGroupAdmin: z.boolean().default(true),
    multiBubble: z.boolean().default(true),
    groupReplyMode: z.enum(['mention_or_name', 'mention_only', 'smart_all']).default('mention_or_name'),
    groupMultiBubble: z.boolean().default(false),
    groupTriggerAliases: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  }).strict().default({
    c2cWaitMs: 1500,
    c2cMaxWaitMs: 5000,
    groupWaitMs: 2500,
    groupMentionWaitMs: 1500,
    groupMaxWaitMs: 8000,
    mergeMixedGroupAdmin: true,
    multiBubble: true,
    groupReplyMode: 'mention_or_name',
    groupMultiBubble: false,
    groupTriggerAliases: [],
  }),
  memory: z.object({
    enabled: z.boolean().default(true),
    autoDistill: z.boolean().default(true),
    distillDelaySec: z.number().int().min(5).max(600).default(45),
    distillEveryTurns: z.number().int().min(1).max(30).default(6),
    distillProvider: z.string().trim().max(160).default(''),
    distillModel: z.string().trim().max(240).default(''),
    distillReasoningEffort: z.string().trim().max(80).default(''),
    injectMemories: z.number().int().min(0).max(30).default(12),
    injectEpisodes: z.number().int().min(0).max(20).default(6),
    injectChars: z.number().int().min(0).max(8000).default(2400),
    sharePrivateAcrossChats: z.boolean().default(false),
  }).strict().default({
    enabled: true,
    autoDistill: true,
    distillDelaySec: 45,
    distillEveryTurns: 6,
    distillProvider: '',
    distillModel: '',
    distillReasoningEffort: '',
    injectMemories: 12,
    injectEpisodes: 6,
    injectChars: 2400,
    sharePrivateAcrossChats: false,
  }),
  conversations: z.object({
    allowCrossSend: z.boolean().default(true),
    allowCrossRead: z.boolean().default(true),
  }).strict().default({ allowCrossSend: true, allowCrossRead: true }),
  speech: z.object({
    enabled: z.boolean().default(false),
    provider: z.enum(['mimo', 'minimax']).default('mimo'),
    asrEnabled: z.boolean().default(true),
    mimo: speechProviderSchema.default({ model: 'mimo-v2.5-tts', voice: 'mimo_default', speed: 1 }),
    minimax: speechProviderSchema.default({ model: 'speech-2.8-hd', voice: 'male-qn-qingse', speed: 1 }),
    maxTextCharacters: z.number().int().min(1).max(5000).default(1000),
    timeoutMs: z.number().int().min(1000).max(180000).default(90000),
  }).strict().default({
    enabled: false,
    provider: 'mimo',
    asrEnabled: true,
    mimo: { model: 'mimo-v2.5-tts', voice: 'mimo_default', speed: 1 },
    minimax: { model: 'speech-2.8-hd', voice: 'male-qn-qingse', speed: 1 },
    maxTextCharacters: 1000,
    timeoutMs: 90000,
  }),
  browser: z.object({
    enabled: z.boolean().default(true),
    accountId: z.string().trim().max(100).default(''),
    maxConcurrent: z.number().int().min(1).max(10).default(1),
    maxSessionMs: z.number().int().min(1000).max(600000).default(120000),
    idleTimeoutMs: z.number().int().min(1000).max(60000).default(15000),
    dailyBudgetMs: z.number().int().min(1000).max(86400000).default(600000),
    actionTimeoutMs: z.number().int().min(1000).max(60000).default(20000),
  }).strict().default({
    enabled: true,
    accountId: '',
    maxConcurrent: 1,
    maxSessionMs: 120000,
    idleTimeoutMs: 15000,
    dailyBudgetMs: 600000,
    actionTimeoutMs: 20000,
  }),
  images: z.object({
    enabled: z.boolean().default(false),
    baseUrl: z.string().trim().max(240).default('https://api.apimart.ai'),
    model: z.string().trim().min(1).max(160).default('gemini-3.1-flash-image-preview'),
    size: z.string().trim().max(40).default('auto'),
    resolution: z.enum(['0.5K', '1K', '2K', '4K']).default('1K'),
    n: z.number().int().min(1).max(4).default(1),
    nsfwCheck: z.boolean().default(false),
    officialFallback: z.boolean().default(false),
    googleSearch: z.boolean().default(false),
    googleImageSearch: z.boolean().default(false),
    version: z.enum(['flare', 'sunburst']).default('flare'),
    quality: z.enum(['auto', 'low', 'medium', 'high', 'xhigh', 'max']).default('auto'),
    outputFormat: z.enum(['png', 'jpeg', 'webp', 'gif', 'svg']).default('png'),
    outputCompression: z.number().int().min(0).max(100).default(85),
    background: z.enum(['auto', 'opaque', 'transparent']).default('auto'),
    moderation: z.enum(['low', 'auto']).default('low'),
    complexity: z.enum(['', 'low', 'medium', 'high']).default(''),
    frameCount: z.number().int().min(2).max(16).default(9),
    frameDurationMs: z.number().int().min(20).max(5000).default(200),
    svgModel: z.string().trim().max(160).default('gpt-5.4-mini'),
    svgReasoningEffort: z.enum(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']).default(''),
    timeoutMs: z.number().int().min(1000).max(120000).default(30000),
    pollIntervalMs: z.number().int().min(3000).max(30000).default(4000),
    maxWaitMs: z.number().int().min(180000).max(600000).default(300000),
    maxPromptCharacters: z.number().int().min(1).max(16000).default(8000),
    maxImageBytes: z.number().int().min(1024).max(20971520).default(20971520),
    dailyLimit: z.number().int().min(1).max(1000).default(10),
  }).strict().default({
    enabled: false,
    baseUrl: 'https://api.apimart.ai',
    model: 'gemini-3.1-flash-image-preview',
    size: 'auto',
    resolution: '1K',
    n: 1,
    nsfwCheck: false,
    officialFallback: false,
    googleSearch: false,
    googleImageSearch: false,
    version: 'flare',
    quality: 'auto',
    outputFormat: 'png',
    outputCompression: 85,
    background: 'auto',
    moderation: 'low',
    complexity: '',
    frameCount: 9,
    frameDurationMs: 200,
    svgModel: 'gpt-5.4-mini',
    svgReasoningEffort: '',
    timeoutMs: 30000,
    pollIntervalMs: 4000,
    maxWaitMs: 300000,
    maxPromptCharacters: 8000,
    maxImageBytes: 20971520,
    dailyLimit: 10,
  }),
  deployments: z.object({
    enabled: z.boolean().default(false),
    acceptedTerms: z.boolean().default(false),
    workersSubdomain: z.string().trim().max(120).default(''),
    deployPrefix: z.string().trim().max(60).default('zeta-tmp-'),
    defaultTtlMinutes: z.number().int().min(5).max(10080).default(1440),
    maxFiles: z.number().int().min(1).max(1000).default(1000),
    maxFileBytes: z.number().int().min(1024).max(5242880).default(5242880),
    maxTotalBytes: z.number().int().min(1024).max(26214400).default(26214400),
    timeoutMs: z.number().int().min(1000).max(120000).default(60000),
    maxActive: z.number().int().min(1).max(20).default(3),
  }).strict().default({
    enabled: false,
    acceptedTerms: false,
    workersSubdomain: '',
    deployPrefix: 'zeta-tmp-',
    defaultTtlMinutes: 1440,
    maxFiles: 1000,
    maxFileBytes: 5242880,
    maxTotalBytes: 26214400,
    timeoutMs: 60000,
    maxActive: 3,
  }),
  life: z.object({
    enabled: z.boolean().default(false),
    fullAccess: z.boolean().default(true),
    minIntervalMinutes: z.number().int().min(1).max(1440).default(5),
    defaultMinutes: z.number().int().min(5).max(1440).default(60),
    maxMinutes: z.number().int().min(10).max(1440).default(360),
    maxDailyRuns: z.number().int().min(1).max(1000).default(48),
    timeZone: z.string().default('Asia/Shanghai').refine((value) => {
      try {
        new Intl.DateTimeFormat('zh-CN', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, '时区无效'),
    quietStart: z.number().int().min(0).max(23).default(23),
    quietEnd: z.number().int().min(0).max(23).default(8),
    targets: z.array(contactTargetPattern).max(100).default([]),
    blockedTargets: z.array(contactTargetPattern).max(200).default([]),
    contactAllKnown: z.boolean().default(true),
    readTargets: z.array(targetPattern).max(100).default([]),
    readAllKnown: z.boolean().default(true),
    allowContact: z.boolean().default(false),
    allowMemes: z.boolean().default(true),
    allowSpeech: z.boolean().default(false),
    dailyContactLimit: z.number().int().min(0).max(100).default(3),
    contactCooldownMinutes: z.number().int().min(0).max(10080).default(0),
    provider: z.string().trim().max(160).default(''),
    model: z.string().trim().max(240).default(''),
    reasoningEffort: z.string().trim().max(80).default(''),
    preset: z.string().trim().max(160).default(''),
    interests: z.string().max(4000).default('自由探索有趣的知识、创作、整理自己的想法；没有想做的事情可以休息。'),
  }).strict().default({
    enabled: false,
    fullAccess: true,
    minIntervalMinutes: 5,
    defaultMinutes: 60,
    maxMinutes: 360,
    maxDailyRuns: 48,
    timeZone: 'Asia/Shanghai',
    quietStart: 23,
    quietEnd: 8,
    targets: [],
    blockedTargets: [],
    contactAllKnown: true,
    readTargets: [],
    readAllKnown: true,
    allowContact: false,
    allowMemes: true,
    allowSpeech: false,
    dailyContactLimit: 3,
    contactCooldownMinutes: 0,
    provider: '',
    model: '',
    reasoningEffort: '',
    preset: '',
    interests: '自由探索有趣的知识、创作、整理自己的想法；没有想做的事情可以休息。',
  }),
  rotation: z.object({
    enabled: z.boolean().default(true),
    groupEnabled: z.boolean().default(true),
    c2cEnabled: z.boolean().default(false),
    mode: z.enum(['interval', 'daily']).default('interval'),
    groupIntervalHours: z.number().int().min(1).max(168).default(6),
    c2cIntervalHours: z.number().int().min(1).max(336).default(24),
    dailyHour: z.number().int().min(0).max(23).default(4),
    maxMessages: z.number().int().min(0).max(500).default(80),
    maxTokens: z.number().int().min(0).max(500000).default(60000),
    keepRecentTurns: z.number().int().min(0).max(20).default(6),
    distillBeforeRotate: z.boolean().default(true),
    notifyOnRotate: z.boolean().default(false),
  }).strict().default({
    enabled: true,
    groupEnabled: true,
    c2cEnabled: false,
    mode: 'interval',
    groupIntervalHours: 6,
    c2cIntervalHours: 24,
    dailyHour: 4,
    maxMessages: 80,
    maxTokens: 60000,
    keepRecentTurns: 6,
    distillBeforeRotate: true,
    notifyOnRotate: false,
  }),
}).strict();

export type CompanionSettings = z.infer<typeof settingsSchema>;
export type ChatBatchSettings = CompanionSettings['chat'];
export type GroupReplyMode = CompanionSettings['chat']['groupReplyMode'];
export type ImageSettings = CompanionSettings['images'];
export type RotationSettings = CompanionSettings['rotation'];
export const defaultSettings = (): CompanionSettings =>
  settingsSchema.parse({ ...DEFAULT_IDENTITY, habits: [...DEFAULT_IDENTITY.habits] });

const bindingSchema = z.object({
  key: z.string(),
  appId: z.string(),
  scope: z.enum(['c2c', 'group']),
  peerId: z.string(),
  sessionId: z.string(),
  title: z.string().optional(),
});

const conversationSchema = z.object({
  key: z.string(),
  appId: z.string(),
  scope: z.enum(['c2c', 'group']),
  peerId: z.string(),
  target: targetPattern,
  title: z.string().optional(),
  alias: z.string().max(80).optional(),
  sessionId: z.string().optional(),
  lastSeenAt: z.number(),
  active: z.boolean(),
  activeObservedAt: z.number().optional(),
});

const lifeSchema = z.object({
  nextWakeAt: z.number().nonnegative().optional(),
  nextWakeReason: z.string().max(500).default(''),
  planRevision: z.number().int().nonnegative().default(0),
  runId: z.string().optional(),
  claimedRunId: z.string().optional(),
  runDay: z.string().default(''),
  runCount: z.number().int().nonnegative().default(0),
  planningInitialized: z.boolean().default(false),
  sessionId: z.string().optional(),
  scheduleId: z.string().optional(),
  lastRunAt: z.number().default(0),
  lastFinishedAt: z.number().default(0),
  status: z.enum(['idle', 'running', 'disabled', 'error']).default('disabled'),
  summary: z.string().default(''),
  focus: z.string().default(''),
  error: z.string().optional(),
  contactDay: z.string().default(''),
  contactCount: z.number().default(0),
  contacts: z.record(z.string(), z.number()).default({}),
});
export type LifeState = z.infer<typeof lifeSchema>;

const effectSchema = z.object({
  status: z.enum(['pending', 'succeeded', 'failed', 'unknown']),
  kind: z.string(),
  target: z.string(),
  createdAt: z.number(),
  result: z.record(z.string(), z.unknown()).optional(),
  error: z.string().optional(),
});
export type EffectRecord = z.infer<typeof effectSchema>;

const migrationSchema = z.object({
  backupId: z.string(),
  backupDigest: z.string().default(''),
  status: z.enum(['restoring', 'complete']),
  dataRoot: z.string(),
  workspaceRoot: z.string(),
  restartRequired: z.boolean(),
  qqPaused: z.boolean(),
  activationPending: z.boolean().default(false),
  pathMappings: z.record(z.string(), z.string()),
  pendingSchedules: z.array(z.unknown()).default([]),
  groupBuffers: z.array(z.unknown()).default([]),
  error: z.string().optional(),
});
export type MigrationState = z.infer<typeof migrationSchema>;

export const stateSnapshotSchema = z.object({
  version: z.literal(2),
  tables: z.object({
    settings: z.record(z.string(), settingsSchema),
    identity: z.record(z.string(), identityRecordSchema),
    bindings: z.record(z.string(), bindingSchema),
    conversations: z.record(z.string(), conversationSchema),
    life: z.record(z.string(), lifeSchema),
    effects: z.record(z.string(), effectSchema),
  }).strict(),
}).strict();
export type StateSnapshot = z.infer<typeof stateSnapshotSchema>;

const spec = defineDomain({
  name: 'feiyu_companion_v1',
  version: 1,
  tables: {
    settings: domainTable(settingsSchema),
    identity: domainTable(identityRecordSchema),
    bindings: domainTable(bindingSchema),
    conversations: domainTable(conversationSchema),
    life: domainTable(lifeSchema),
    effects: domainTable(effectSchema),
    migration: domainTable(migrationSchema),
  },
});

export const PUBLIC_SPACE = 'self:companion';

export const spaceDirectory = (space: string): string =>
  createHash('sha256').update(space).digest('hex').slice(0, 32);

export function qqConversationKey(appId: string, scope: 'c2c' | 'group', peerId: string): string {
  if (!appId || !peerId || /[\s\u0000]/.test(appId + peerId)) {
    throw new Error('QQ 会话标识无效');
  }
  return `qq:${appId}:${scope}:${peerId}`;
}

function conversationRecord(value: ConversationRecord): ConversationRecord {
  return {
    key: value.key,
    appId: value.appId,
    scope: value.scope,
    peerId: value.peerId,
    target: value.target,
    lastSeenAt: value.lastSeenAt,
    active: value.active,
    ...(value.title !== undefined ? { title: value.title } : {}),
    ...(value.alias !== undefined ? { alias: value.alias } : {}),
    ...(value.sessionId !== undefined ? { sessionId: value.sessionId } : {}),
    ...(value.activeObservedAt !== undefined ? { activeObservedAt: value.activeObservedAt } : {}),
  };
}

function profileOf(value: Pick<CompanionSettings, 'name' | 'persona' | 'speakingStyle' | 'habits' | 'mood' | 'currentFocus'>): IdentityProfile {
  return identityProfileSchema.parse({
    name: value.name,
    persona: value.persona,
    speakingStyle: value.speakingStyle,
    habits: value.habits,
    mood: value.mood,
    currentFocus: value.currentFocus,
  });
}

function sameProfile(left: IdentityProfile, right: IdentityProfile): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

interface IdentityWriteContext {
  sourceSessionId?: string;
  signal?: AbortSignal;
  beforeCommit?: () => void;
}

interface SettingsWriteOptions extends IdentityWriteContext {
  expectedIdentityRevision?: number;
  preserveIdentity?: boolean;
  reason?: string;
  onCommitted?: (snapshot: { settings: CompanionSettings; identity: IdentityView }) => void;
}

export function isDomainClosedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown; message?: unknown };
  if (e.name === 'DomainError' && e.code === 'closed') return true;
  const msg = typeof e.message === 'string' ? e.message : '';
  return /domain\s+'[^']+'\s+is closed/i.test(msg);
}

export class CompanionState {
  private settingsChain: Promise<unknown> = Promise.resolve();
  private writeChain: Promise<unknown> = Promise.resolve();
  private closing = false;
  private _closed = false;
  private closePromise?: Promise<void>;

  private constructor(private readonly domain: Domain<typeof spec>) {}

  get closed(): boolean {
    const raw = this.domain as unknown as { closed?: boolean; disposing?: boolean };
    return this._closed || this.closing || raw.closed === true || raw.disposing === true;
  }

  static async open(ctx: Context): Promise<CompanionState> {
    const domain = await ctx.storageDomain.open(spec);
    const state = new CompanionState(domain);
    try {
      if (!state.domain.table('settings').get('main')) {
        await state.domain.table('settings').put('main', defaultSettings());
      }
      if (!state.domain.table('identity').get('main')) {
        const s = settingsSchema.parse(state.domain.table('settings').get('main'));
        await state.domain.table('identity').put('main', {
          current: profileOf(s),
          revision: 0,
          updatedAt: new Date().toISOString(),
          history: [],
        });
      }
      if (!state.domain.table('life').get('main')) {
        await state.domain.table('life').put('main', lifeSchema.parse({}));
      }
      for (const [id, effect] of state.domain.table('effects').entries()) {
        if (effect.status === 'pending') {
          await state.domain.table('effects').put(id, { ...effect, status: 'unknown' });
        }
      }
      return state;
    } catch (err) {
      await domain.close().catch(() => {});
      throw err;
    }
  }

  get settings(): CompanionSettings {
    return settingsSchema.parse({
      ...structuredClone(this.domain.table('settings').get('main')!),
      ...structuredClone(this.domain.table('identity').get('main')!.current),
    });
  }

  get identity(): IdentityView {
    const { current, ...record } = structuredClone(this.domain.table('identity').get('main')!);
    return { ...current, ...record };
  }

  get speech(): SpeechSettings {
    return this.settings.speech;
  }

  private serializeSettings<T>(run: () => Promise<T>): Promise<T> {
    const result = this.settingsChain.then(run);
    this.settingsChain = result.catch(() => {});
    return result;
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.writeChain.then(fn);
    this.writeChain = result.catch(() => {});
    return result;
  }

  private async commitIdentity(
    profile: IdentityProfile,
    expectedRevision: number,
    reason: string,
    context: IdentityWriteContext = {},
  ): Promise<IdentityView> {
    context.signal?.throwIfAborted();
    context.beforeCommit?.();
    await this.domain.table('identity').update('main', (record) => {
      context.signal?.throwIfAborted();
      context.beforeCommit?.();
      if (record.revision !== expectedRevision) {
        throw new Error('人设已变化，请先读取最新版本再修改');
      }
      if (sameProfile(record.current, profile)) return record;
      const now = new Date().toISOString();
      const revision = record.revision + 1;
      return identityRecordSchema.parse({
        current: profile,
        revision,
        updatedAt: now,
        history: [
          ...record.history,
          {
            revision,
            reason,
            createdAt: now,
            ...(context.sourceSessionId ? { sourceSessionId: context.sourceSessionId } : {}),
            before: record.current,
            after: profile,
          },
        ].slice(-30),
      });
    });
    return this.identity;
  }

  updateIdentity(input: IdentityUpdate, context: IdentityWriteContext = {}): Promise<IdentityView> {
    const update = identityUpdateSchema.parse(input);
    return this.serializeSettings(async () => {
      context.signal?.throwIfAborted();
      context.beforeCommit?.();
      const record = this.domain.table('identity').get('main')!;
      const { reason, expected_revision, ...patch } = update;
      const profile = identityProfileSchema.parse({ ...record.current, ...patch });
      return this.commitIdentity(profile, expected_revision, reason, context);
    });
  }

  setMoodQuietly(patch: { mood?: string; currentFocus?: string }): Promise<IdentityView> {
    return this.serializeSettings(async () => {
      const next = await this.domain.table('identity').update('main', (record) => {
        const current = identityProfileSchema.parse({
          ...record.current,
          ...(patch.mood !== undefined ? { mood: patch.mood.trim().slice(0, 300) } : {}),
          ...(patch.currentFocus !== undefined ? { currentFocus: patch.currentFocus.trim().slice(0, 500) } : {}),
        });
        return { ...record, current, updatedAt: new Date().toISOString() };
      });
      await this.domain.table('settings').update('main', (s) => ({
        ...s,
        mood: next.current.mood,
        currentFocus: next.current.currentFocus,
      }));
      return this.identity;
    });
  }

  resetIdentity(expectedRevision = this.identity.revision): Promise<IdentityView> {
    return this.updateIdentity({
      ...DEFAULT_IDENTITY,
      habits: [...DEFAULT_IDENTITY.habits],
      expected_revision: expectedRevision,
      reason: '恢复默认小鲸鱼设定',
    });
  }

  setSettings(value: unknown, options: SettingsWriteOptions = {}): Promise<CompanionSettings> {
    const parsed = settingsSchema.parse(value);
    return this.serializeSettings(() => this.commitSettings(parsed, options));
  }

  patchSettings(changes: unknown, options: SettingsWriteOptions = {}): Promise<CompanionSettings> {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
      return Promise.reject(new Error('请提供有效的设置补丁对象'));
    }
    const patch = structuredClone(changes);
    const identityChanged = ['name', 'persona', 'speakingStyle', 'habits', 'mood', 'currentFocus']
      .some((key) => Object.hasOwn(patch, key));
    return this.serializeSettings(async () => {
      options.signal?.throwIfAborted();
      options.beforeCommit?.();
      const parsed = settingsSchema.parse(mergeSettingsPatch(this.settings, patch));
      return this.commitSettings(
        parsed,
        identityChanged ? options : { ...options, expectedIdentityRevision: undefined, preserveIdentity: true },
      );
    });
  }

  private async commitSettings(parsed: CompanionSettings, options: SettingsWriteOptions): Promise<CompanionSettings> {
    options.signal?.throwIfAborted();
    options.beforeCommit?.();
    const record = this.domain.table('identity').get('main')!;
    const profile = options.preserveIdentity ? structuredClone(record.current) : profileOf(parsed);
    if (options.expectedIdentityRevision !== undefined && options.expectedIdentityRevision !== record.revision) {
      throw new Error('人设已变化，请刷新当前身份后再保存');
    }
    options.signal?.throwIfAborted();
    options.beforeCommit?.();
    await this.domain.table('settings').put('main', { ...parsed, ...record.current });
    if (!sameProfile(record.current, profile)) {
      await this.commitIdentity(
        profile,
        options.expectedIdentityRevision ?? record.revision,
        options.reason ?? '管理页调整身份设定',
        options,
      );
      await this.domain.table('settings').put('main', { ...parsed, ...profile });
    }
    const settings = this.settings;
    options.onCommitted?.({ settings, identity: this.identity });
    return settings;
  }

  bindings(): ConversationBinding[] {
    return [...this.domain.table('bindings').entries()].map(([, v]) => structuredClone(v));
  }

  binding(sessionId: string): ConversationBinding | undefined {
    const value = this.domain.table('bindings').get(sessionId);
    return value && structuredClone(value);
  }

  async bind(binding: ConversationBinding): Promise<void> {
    await this.domain.table('bindings').put(binding.sessionId, bindingSchema.parse(binding));
    await this.observeConversation(binding);
  }

  conversations(appId?: string): ConversationRecord[] {
    return [...this.domain.table('conversations').entries()]
      .map(([, v]) => conversationRecord(v))
      .filter((v) => appId === undefined || v.appId === appId)
      .toSorted((a, b) => b.lastSeenAt - a.lastSeenAt || a.target.localeCompare(b.target));
  }

  observeConversation(input: {
    appId: string;
    scope: 'c2c' | 'group';
    peerId: string;
    title?: string;
    sessionId?: string;
    active?: boolean;
    seenAt?: number;
  }): Promise<ConversationRecord> {
    const seenAt = input.seenAt ?? Date.now();
    return this.serial(async () => {
      const key = qqConversationKey(input.appId, input.scope, input.peerId);
      const table = this.domain.table('conversations');
      const merge = (old?: ConversationRecord): ConversationRecord =>
        conversationRecord(
          conversationSchema.parse({
            ...old,
            key,
            appId: input.appId,
            scope: input.scope,
            peerId: input.peerId,
            target: `${input.scope}:${input.peerId}`,
            title: input.title ?? old?.title ?? `${input.scope === 'group' ? '群聊' : '私聊'} ${input.peerId}`,
            sessionId: input.sessionId ?? old?.sessionId,
            active:
              input.active !== undefined && seenAt >= (old?.activeObservedAt ?? old?.lastSeenAt ?? 0)
                ? input.active
                : old?.active ?? true,
            activeObservedAt:
              input.active !== undefined ? Math.max(old?.activeObservedAt ?? 0, seenAt) : old?.activeObservedAt,
            lastSeenAt: Math.max(old?.lastSeenAt ?? 0, seenAt),
          }),
        );
      if (!table.get(key)) {
        const record = merge();
        await table.put(key, record);
        return structuredClone(record);
      }
      return structuredClone(await table.update(key, merge));
    });
  }

  async renameConversation(appId: string, destination: string, alias: string): Promise<ConversationRecord> {
    const record = this.conversations(appId).find((v) => v.target === destination);
    if (!record) throw new Error('未知 QQ 会话，请先让机器人收到该会话的消息');
    const title = z.string().trim().max(80).parse(alias);
    return structuredClone(
      await this.domain.table('conversations').update(record.key, (old) =>
        conversationRecord({ ...old, alias: title || undefined }),
      ),
    );
  }

  get life(): LifeState {
    return structuredClone(this.domain.table('life').get('main')!);
  }

  updateLife(fn: (current: LifeState) => LifeState): Promise<LifeState> {
    return this.domain.table('life').update('main', (current) => lifeSchema.parse(fn(structuredClone(current))));
  }

  effect(id: string): EffectRecord | undefined {
    const value = this.domain.table('effects').get(id);
    return value && structuredClone(value);
  }

  async putEffect(id: string, effect: EffectRecord): Promise<void> {
    await this.domain.table('effects').put(id, effectSchema.parse(effect));
  }

  get migration(): MigrationState | undefined {
    const value = this.domain.table('migration').get('main');
    return value && structuredClone(value);
  }

  async setMigration(value: z.input<typeof migrationSchema>): Promise<void> {
    await this.domain.table('migration').put('main', migrationSchema.parse(value));
  }

  async consumeMigrationGroup(appId: string, peerId: string): Promise<void> {
    if (!this.migration?.groupBuffers.length) return;
    await this.domain.table('migration').update('main', (current) => ({
      ...current,
      groupBuffers: current.groupBuffers.filter((raw) => {
        const v = raw as { appId?: string; peerId?: string };
        return v.appId !== appId || v.peerId !== peerId;
      }),
    }));
  }

  async clearRuntimeData(): Promise<{
    bindingsCleared: number;
    conversationsCleared: number;
    effectsCleared: number;
    sessionIds: string[];
  }> {
    return this.serial(async () => {
      const sessionIds = new Set<string>();
      const bindingsTable = this.domain.table('bindings');
      const bindingKeys = [...bindingsTable.keys()];
      for (const [, b] of bindingsTable.entries()) {
        if (b.sessionId) sessionIds.add(b.sessionId);
      }
      for (const k of bindingKeys) await bindingsTable.delete(k);

      const convTable = this.domain.table('conversations');
      const convKeys = [...convTable.keys()];
      for (const [, c] of convTable.entries()) {
        if (c.sessionId) sessionIds.add(c.sessionId);
      }
      for (const k of convKeys) await convTable.delete(k);

      const effectsTable = this.domain.table('effects');
      const effectKeys = [...effectsTable.keys()];
      for (const k of effectKeys) await effectsTable.delete(k);

      return {
        bindingsCleared: bindingKeys.length,
        conversationsCleared: convKeys.length,
        effectsCleared: effectKeys.length,
        sessionIds: [...sessionIds],
      };
    });
  }

  async snapshot(): Promise<StateSnapshot> {
    await Promise.all([this.settingsChain, this.writeChain]);
    const read = (name: keyof StateSnapshot['tables']) =>
      Object.fromEntries(this.domain.table(name).entries());
    return stateSnapshotSchema.parse(
      JSON.parse(
        JSON.stringify({
          version: 2,
          tables: {
            settings: { ...read('settings'), main: this.settings },
            identity: read('identity'),
            bindings: read('bindings'),
            conversations: read('conversations'),
            life: read('life'),
            effects: read('effects'),
          },
        }),
      ),
    );
  }

  async restoreSnapshot(snapshot: StateSnapshot): Promise<void> {
    const value = stateSnapshotSchema.parse(snapshot);
    if (!value.tables.settings.main || !value.tables.life.main || !value.tables.identity.main) {
      throw new Error('备份缺少核心设置、人设或自主生活状态');
    }
    await Promise.all([this.settingsChain, this.writeChain]);
    for (const name of ['settings', 'identity', 'bindings', 'conversations', 'life', 'effects'] as const) {
      const table = this.domain.table(name);
      for (const key of table.keys()) {
        if (!Object.hasOwn(value.tables[name], key)) await table.delete(key);
      }
      for (const [key, record] of Object.entries(value.tables[name])) {
        await table.put(key, record as never);
      }
    }
  }

  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.closePromise = (async () => {
      await Promise.allSettled([this.settingsChain, this.writeChain]);
      try {
        await this.domain.close();
      } finally {
        this._closed = true;
      }
    })();
    return this.closePromise;
  }
}

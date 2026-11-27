import React, { useEffect, useState } from 'react';
import type { QQConnectionStatus } from '../shared/bind-protocol.ts';
import { COMPANION_API_PATH } from '../shared/http-paths.ts';
import {
  IMAGE_MODEL_SPECS,
  resolveImageModelSpec,
  type ImageBackground,
  type ImageComplexity,
  type ImageGptVersion,
  type ImageModeration,
  type ImageOutputFormat,
  type ImageQuality,
  type ImageResolution,
  type ImageSvgReasoningEffort,
} from '../shared/image-models.ts';
import { BindPage } from './bind-page.ts';
import { ConfigPanel } from './config-panel.ts';
import { ModelSelect, ReasoningEffortSelect, type ModelOptionItem } from './model-select.ts';
import { apiJson, downloadBase64File, fileToBase64 } from './settings-draft.ts';
import { BigFishEmblem, ensureCompanionStyles, SwitchControl } from './styles.ts';

const MIMO_TTS_MODEL_OPTIONS = ['mimo-v2.5-tts', 'mimo-v2-tts'] as const;
const MINIMAX_TTS_MODEL_OPTIONS = [
  'speech-2.8-hd',
  'speech-2.8-turbo',
  'speech-2.6-hd',
  'speech-2.6-turbo',
  'speech-02-hd',
  'speech-02-turbo',
] as const;
const SPEECH_SPEED_OPTIONS = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

const h = React.createElement;

type TabId = 'identity' | 'memory' | 'life' | 'memes' | 'speech' | 'creative' | 'qq' | 'security' | 'backup';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'identity', label: '人设与形象' },
  { id: 'memory', label: '记忆与关系' },
  { id: 'life', label: '自主生活' },
  { id: 'memes', label: '表情包' },
  { id: 'speech', label: '语音' },
  { id: 'creative', label: '生图与网页' },
  { id: 'qq', label: 'QQ 绑定与会话' },
  { id: 'security', label: '权限与安全' },
  { id: 'backup', label: '数据与备份' },
];

interface PersonItem {
  id: string;
  displayName: string;
  aliases: string[];
  relationship: string;
  impression: string;
  commStyle: string;
  notes: string;
  identities?: Array<{ appId: string; scope: string; openId: string }>;
}

interface MemoryItem {
  id: string;
  kind: string;
  content: string;
  audience: string;
  importance: number;
  pinned: boolean;
  personName?: string;
}

interface EpisodeItem {
  id: string;
  conversationLabel: string;
  summary: string;
  occurredAt: number;
}

interface HandoverItem {
  conversationKey: string;
  conversationLabel: string;
  scope: 'c2c' | 'group' | 'life';
  peerId: string;
  summary: string;
  ongoingTopics: string[];
  openLoops: string[];
  recentExcerpt: string;
  reason: string;
  messageCount: number;
  tokenCount: number;
  rotatedAt: number;
}

interface ContactCandidateItem {
  target: string;
  kind: 'c2c' | 'group' | 'group_mention';
  scope: 'c2c' | 'group';
  peerId: string;
  memberOpenId?: string;
  personId?: string;
  label: string;
  groupLabel?: string;
  active: boolean;
  lastSeenAt: number;
  lifeAllowed: boolean;
  explicitlyBlocked: boolean;
  explicitlyAllowed: boolean;
}

interface MemeItem {
  id: string;
  source: 'builtin' | 'shared';
  tag: string;
  fileName: string;
  filePath: string;
  caption: string;
  keywords: string;
}

interface StateResponse {
  identity: {
    name: string;
    persona: string;
    speakingStyle: string;
    habits: string[];
    mood: string;
    currentFocus: string;
    revision: number;
  };
  settings: {
    security: {
      administrators: string[];
      defaultPermissionMode?: 'danger-full-access' | 'workspace-write' | 'read-only';
    };
    chat: {
      c2cWaitMs: number;
      c2cMaxWaitMs: number;
      groupWaitMs: number;
      groupMentionWaitMs: number;
      groupMaxWaitMs: number;
      mergeMixedGroupAdmin: boolean;
      multiBubble: boolean;
      groupReplyMode?: 'mention_or_name' | 'mention_only' | 'smart_all';
      groupMultiBubble?: boolean;
      groupTriggerAliases?: string[];
    };
    conversations: { allowCrossRead: boolean; allowCrossSend: boolean };
    memory: {
      enabled: boolean;
      autoDistill: boolean;
      distillDelaySec: number;
      distillEveryTurns: number;
      distillProvider: string;
      distillModel: string;
      distillReasoningEffort: string;
      injectMemories: number;
      injectEpisodes: number;
      sharePrivateAcrossChats: boolean;
    };
    speech: {
      enabled: boolean;
      provider: 'mimo' | 'minimax';
      asrEnabled: boolean;
      mimo: { model: string; voice: string; speed: number; emotion?: string };
      minimax: { model: string; voice: string; speed: number; emotion?: string };
    };
    browser: { enabled: boolean; accountId: string };
    images: {
      enabled: boolean;
      baseUrl: string;
      model: string;
      size: string;
      resolution: ImageResolution;
      n: number;
      nsfwCheck: boolean;
      officialFallback: boolean;
      googleSearch: boolean;
      googleImageSearch: boolean;
      version: ImageGptVersion;
      quality: ImageQuality;
      outputFormat: ImageOutputFormat;
      outputCompression: number;
      background: ImageBackground;
      moderation: ImageModeration;
      complexity: ImageComplexity;
      frameCount: number;
      frameDurationMs: number;
      svgModel: string;
      svgReasoningEffort: ImageSvgReasoningEffort;
      timeoutMs: number;
      pollIntervalMs: number;
      maxWaitMs: number;
      dailyLimit: number;
    };
    deployments: { enabled: boolean; workersSubdomain: string; deployPrefix: string; defaultTtlMinutes: number };
    life: {
      enabled: boolean;
      fullAccess?: boolean;
      minIntervalMinutes: number;
      defaultMinutes: number;
      maxMinutes: number;
      quietStart: number;
      quietEnd: number;
      allowContact: boolean;
      allowMemes: boolean;
      allowSpeech: boolean;
      dailyContactLimit: number;
      targets: string[];
      blockedTargets: string[];
      contactAllKnown: boolean;
      readTargets: string[];
      readAllKnown: boolean;
      interests: string;
      provider: string;
      model: string;
      reasoningEffort: string;
      preset: string;
    };
    rotation: {
      enabled: boolean;
      groupEnabled: boolean;
      c2cEnabled: boolean;
      mode: 'interval' | 'daily';
      groupIntervalHours: number;
      c2cIntervalHours: number;
      dailyHour: number;
      maxMessages: number;
      maxTokens: number;
      keepRecentTurns: number;
      distillBeforeRotate: boolean;
      notifyOnRotate: boolean;
    };
  };
  life: {
    enabled: boolean;
    running: boolean;
    status?: string;
    sessionId?: string;
    focus: string;
    summary: string;
    error?: string;
    lastRunAt?: number;
    lastFinishedAt?: number;
    nextWakeAt?: number;
    nextWakeReason: string;
  };
  credentials: { mimo: boolean; minimax: boolean; cloudflare: boolean; apimart: boolean };
  voices?: Array<{ id: string; name: string; provider: 'mimo' | 'minimax'; group?: string }>;
  personaPhoto: { configured: boolean; description?: string };
  conversations: Array<{
    key: string;
    target: string;
    title?: string;
    alias?: string;
    active: boolean;
    activeSession?: boolean;
    messageCount?: number;
    tokenCount?: number;
    lastRotatedAt?: number;
    handoverSummary?: string;
  }>;
  handovers?: HandoverItem[];
  contactCandidates?: ContactCandidateItem[];
  knownUsers?: Array<{ openId: string; label: string; source: 'person' | 'c2c' | 'allowlist' }>;
  qqConnection?: QQConnectionStatus;
  memoryStats: {
    people?: number;
    memories?: number;
    episodes?: number;
    pendingTurns?: number;
    peopleCount?: number;
    memoryCount?: number;
    episodeCount?: number;
  };
  models: ModelOptionItem[];
  defaultModel?: { provider: string; model: string; reasoningEffort?: string };
  presets: Array<{ id: string; name?: string }>;
}

const KIND_LABELS: Record<string, string> = {
  fact: '事实',
  preference: '偏好',
  promise: '约定',
  experience: '经历',
  self_note: '随记',
};

export function CompanionPanel() {
  const [tab, setTab] = useState<TabId>('identity');
  const [data, setData] = useState<StateResponse | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Sub-state
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoDesc, setPhotoDesc] = useState('');
  const [people, setPeople] = useState<PersonItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [episodes, setEpisodes] = useState<EpisodeItem[]>([]);
  const [memQuery, setMemQuery] = useState('');
  const [newMemContent, setNewMemContent] = useState('');
  const [newMemKind, setNewMemKind] = useState('fact');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeSourceId, setMergeSourceId] = useState('');

  const [memes, setMemes] = useState<MemeItem[]>([]);
  const [memeTagFilter, setMemeTagFilter] = useState('');
  const [newMemeTag, setNewMemeTag] = useState('happy');
  const [newMemeCaption, setNewMemeCaption] = useState('');

  const [apiKeys, setApiKeys] = useState({ mimo: '', minimax: '', cloudflare: '', apimart: '' });
  const [ttsPreviewText, setTtsPreviewText] = useState('你好呀，今天过得怎么样？');
  const [ttsAudioUrl, setTtsAudioUrl] = useState('');
  const [images, setImages] = useState<Array<{ fileName: string; filePath: string; prompt: string; model?: string }>>([]);
  const [imgTestPrompt, setImgTestPrompt] = useState('一只橘猫坐在阳光木桌上，温暖治愈，细腻光影');
  const [imgTestSelfPortrait, setImgTestSelfPortrait] = useState(false);
  const [deployments, setDeployments] = useState<Array<{ id: string; title: string; url: string; expiresAt: number }>>([]);

  const [selectedAdminFriend, setSelectedAdminFriend] = useState('');
  const [manualAdminOpenId, setManualAdminOpenId] = useState('');
  const [aliasDrafts, setAliasDrafts] = useState<Record<string, string>>({});
  const [backupPass, setBackupPass] = useState('');
  const [backupInfo, setBackupInfo] = useState('');
  const [clearOpts, setClearOpts] = useState({
    conversations: true,
    knowledge: true,
    people: true,
    mediaCache: true,
  });
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    ensureCompanionStyles();
  }, []);

  const flash = (msg: string) => {
    setError('');
    setNotice(msg);
  };

  const refreshState = async () => {
    try {
      const next = await apiJson<StateResponse>('state');
      setData(next);
      const aliases: Record<string, string> = {};
      for (const c of next.conversations) {
        aliases[c.target] = c.alias || '';
      }
      setAliasDrafts(aliases);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载状态失败');
    }
  };

  const refreshPhoto = async () => {
    try {
      const p = await apiJson<{ configured: boolean; dataUrl?: string; description?: string }>('persona-photo');
      setPhotoDataUrl(p.dataUrl || '');
      setPhotoDesc(p.description || '');
    } catch {
      // Ignore
    }
  };

  const refreshMemoryData = async (q = memQuery) => {
    const [p, m, ep] = await Promise.all([
      apiJson<{ people: PersonItem[] }>('people'),
      apiJson<{ memories: MemoryItem[] }>(q ? `memories?query=${encodeURIComponent(q)}` : 'memories'),
      apiJson<{ episodes: EpisodeItem[] }>('episodes'),
    ]);
    setPeople(p.people);
    setMemories(m.memories);
    setEpisodes(ep.episodes);
  };

  const refreshMemes = async () => {
    const res = await apiJson<{ memes: MemeItem[] }>(memeTagFilter ? `memes?tag=${encodeURIComponent(memeTagFilter)}` : 'memes');
    setMemes(res.memes);
  };

  const refreshCreative = async () => {
    const [imgRes, depRes] = await Promise.all([
      apiJson<{ items: Array<{ fileName: string; filePath: string; prompt: string }> }>('images'),
      apiJson<{ items: Array<{ id: string; title: string; url: string; expiresAt: number }> }>('deployments'),
    ]);
    setImages(imgRes.items);
    setDeployments(depRes.items);
  };

  useEffect(() => {
    void refreshState();
    void refreshPhoto();
  }, []);

  useEffect(() => {
    if (tab === 'memory') void refreshMemoryData();
    else if (tab === 'memes') void refreshMemes();
    else if (tab === 'creative') void refreshCreative();
  }, [tab]);

  useEffect(() => {
    if (tab !== 'life' || !data?.life.running) return;
    const timer = setInterval(() => {
      void refreshState();
    }, 2500);
    return () => clearInterval(timer);
  }, [tab, data?.life.running]);

  if (!data) {
    return h(
      'div',
      { className: 'dfy-root' },
      h('div', { className: 'dfy-card' }, h('span', { className: 'dfy-hint' }, error || '正在加载大肥鱼控制台...')),
    );
  }

  const peopleCount = data.memoryStats?.people ?? data.memoryStats?.peopleCount ?? 0;
  const memoryCount = data.memoryStats?.memories ?? data.memoryStats?.memoryCount ?? 0;
  const episodeCount = data.memoryStats?.episodes ?? data.memoryStats?.episodeCount ?? 0;
  const pendingTurnsCount = data.memoryStats?.pendingTurns ?? 0;

  const patchSettings = async (patch: Record<string, unknown>, successMsg = '设置已保存') => {
    setBusy(true);
    try {
      await apiJson('settings', { method: 'PATCH', body: { patch } });
      await refreshState();
      flash(successMsg);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存设置失败');
    } finally {
      setBusy(false);
    }
  };

  const saveCredential = async (provider: 'mimo' | 'minimax' | 'cloudflare' | 'apimart', value: string | null) => {
    setBusy(true);
    try {
      await apiJson('credential', { method: 'POST', body: { provider, value } });
      setApiKeys({ ...apiKeys, [provider]: '' });
      await refreshState();
      flash(`${provider} 密钥已更新`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存密钥失败');
    } finally {
      setBusy(false);
    }
  };

  const renderIdentityTab = () =>
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '角色身份与性格'),
            h('p', { className: 'dfy-card-desc' }, '全部 QQ 私聊、群聊与自主生活共享同一份纯净人格'),
          ),
          h('span', { className: 'dfy-badge dfy-badge-brand' }, `版本 r${data.identity.revision}`),
        ),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '昵称'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '例如：小鲸鱼',
              value: data.identity.name,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setData({ ...data, identity: { ...data.identity, name: e.target.value } }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '当前心情'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '例如：挺放松的，正刷着消息看看有什么新鲜事',
              value: data.identity.mood,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setData({ ...data, identity: { ...data.identity, mood: e.target.value } }),
            }),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '人设背景与性格特点'),
          h('textarea', {
            rows: 4,
            className: 'dfy-textarea',
            placeholder: '描述角色的背景、脾气、喜好与相处方式',
            value: data.identity.persona,
            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setData({ ...data, identity: { ...data.identity, persona: e.target.value } }),
          }),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '说话风格与口癖'),
          h('textarea', {
            rows: 3,
            className: 'dfy-textarea',
            placeholder: '决定在 QQ 里的语言风格，支持用 ||| 分句发多条气泡',
            value: data.identity.speakingStyle,
            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setData({ ...data, identity: { ...data.identity, speakingStyle: e.target.value } }),
          }),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '最近在想 / 关注的事情'),
          h('input', {
            type: 'text',
            className: 'dfy-input',
            placeholder: '可选：当前挂念的话题或小心思',
            value: data.identity.currentFocus,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
              setData({ ...data, identity: { ...data.identity, currentFocus: e.target.value } }),
          }),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '日常小习惯（每行一条）'),
          h('textarea', {
            rows: 3,
            className: 'dfy-textarea',
            placeholder: '例如：先说出第一反应，不长篇大论',
            value: data.identity.habits.join('\n'),
            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setData({ ...data, identity: { ...data.identity, habits: e.target.value.split('\n') } }),
          }),
        ),
        h(
          'div',
          { className: 'dfy-between' },
          h(
            'div',
            { className: 'dfy-row' },
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-primary',
                disabled: busy,
                onClick: async () => {
                  setBusy(true);
                  try {
                    await apiJson('identity', {
                      method: 'PUT',
                      body: {
                        ...data.identity,
                        habits: data.identity.habits.map((s) => s.trim()).filter(Boolean),
                        expectedRevision: data.identity.revision,
                      },
                    });
                    await refreshState();
                    flash('人设已保存并立即同步到全部对话');
                  } catch (e) {
                    setError(e instanceof Error ? e.message : '保存失败');
                  } finally {
                    setBusy(false);
                  }
                },
              },
              '保存人设',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-secondary',
                disabled: busy,
                onClick: async () => {
                  setBusy(true);
                  try {
                    await apiJson('identity/reset', {
                      method: 'POST',
                      body: { expectedRevision: data.identity.revision },
                    });
                    await refreshState();
                    flash('已恢复默认小鲸鱼人设');
                  } finally {
                    setBusy(false);
                  }
                },
              },
              '恢复默认设定',
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '统一形象参考图'),
            h('p', { className: 'dfy-card-desc' }, '用于自画像生图时保持人物发色、瞳色与穿搭一致'),
          ),
          h(
            'span',
            { className: photoDataUrl ? 'dfy-badge dfy-badge-ok' : 'dfy-badge' },
            photoDataUrl ? '已配置形象图' : '未上传',
          ),
        ),
        h(
          'div',
          { style: { display: 'flex', gap: '16px', alignItems: 'flex-start', flexWrap: 'wrap' } },
          h(
            'div',
            { className: 'dfy-photo-box' },
            photoDataUrl ? h('img', { src: photoDataUrl, alt: '形象参考图' }) : '暂未上传形象参考图',
          ),
          h(
            'div',
            { style: { flex: 1, minWidth: '240px', display: 'flex', flexDirection: 'column', gap: '10px' } },
            h(
              'div',
              { className: 'dfy-field' },
              h('label', { className: 'dfy-label' }, '外观描述'),
              h('input', {
                type: 'text',
                className: 'dfy-input',
                placeholder: '例如：蓝白渐变短发、深蓝瞳孔、浅蓝连衣裙带鲸尾发饰',
                value: photoDesc,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPhotoDesc(e.target.value),
              }),
            ),
            h(
              'div',
              { className: 'dfy-row' },
              h(
                'label',
                { className: 'dfy-btn dfy-btn-secondary dfy-file-label' },
                '选择图片上传',
                h('input', {
                  type: 'file',
                  accept: 'image/png,image/jpeg,image/webp,image/gif',
                  onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataBase64 = await fileToBase64(file);
                    await apiJson('persona-photo', {
                      method: 'POST',
                      body: { dataBase64, fileName: file.name, description: photoDesc },
                    });
                    await refreshPhoto();
                    flash('形象参考图已上传');
                  },
                }),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dfy-btn dfy-btn-primary',
                  onClick: async () => {
                    await apiJson('persona-photo', { method: 'POST', body: { description: photoDesc } });
                    await refreshPhoto();
                    flash('外观描述已保存');
                  },
                },
                '保存描述',
              ),
              photoDataUrl
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'dfy-btn dfy-btn-danger',
                      onClick: async () => {
                        await apiJson('persona-photo', { method: 'DELETE' });
                        await refreshPhoto();
                        flash('已移除形象图');
                      },
                    },
                    '移除图片',
                  )
                : null,
            ),
          ),
        ),
      ),
    );

  const renderMemoryTab = () =>
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { className: 'dfy-stats' },
        h('div', { className: 'dfy-stat' }, h('div', { className: 'dfy-stat-val' }, String(peopleCount)), h('div', { className: 'dfy-stat-lbl' }, '认识的人物')),
        h('div', { className: 'dfy-stat' }, h('div', { className: 'dfy-stat-val' }, String(memoryCount)), h('div', { className: 'dfy-stat-lbl' }, '长期记忆条数')),
        h('div', { className: 'dfy-stat' }, h('div', { className: 'dfy-stat-val' }, String(episodeCount)), h('div', { className: 'dfy-stat-lbl' }, '跨会话情节片段')),
        h('div', { className: 'dfy-stat' }, h('div', { className: 'dfy-stat-val' }, String(pendingTurnsCount)), h('div', { className: 'dfy-stat-lbl' }, '待后台蒸馏回合')),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '混合记忆引擎与隐私边界'),
            h('p', { className: 'dfy-card-desc' }, '即时跨对话记录情节，并在空闲防抖后由轻量模型提炼事实、约定与印象'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary',
              disabled: busy,
              onClick: async () => {
                setBusy(true);
                try {
                  await apiJson('memory/distill', { method: 'POST', body: {} });
                  await refreshState();
                  await refreshMemoryData();
                  flash('已完成待蒸馏对话提炼');
                } finally {
                  setBusy(false);
                }
              },
            },
            '立即蒸馏全部待整理对话',
          ),
        ),
        h(SwitchControl, {
          title: '启用统一跨对话记忆',
          description: '在每次私聊、群聊及自主生活前自动检索相关人物与长期记忆',
          checked: data.settings.memory.enabled,
          onChange: (checked) => void patchSettings({ memory: { enabled: checked } }),
        }),
        h(SwitchControl, {
          title: '后台自动蒸馏长期记忆',
          description: '每轮聊完自动缓冲并防抖归纳记忆；关闭后仍可通过手动按钮整理',
          checked: data.settings.memory.autoDistill,
          onChange: (checked) => void patchSettings({ memory: { autoDistill: checked } }),
        }),
        h(SwitchControl, {
          title: '允许跨私聊提及他人隐私',
          description: '关闭时（推荐），私聊中得知的个人隐私只对本人可见，不会泄露到其他私聊或群里',
          checked: data.settings.memory.sharePrivateAcrossChats,
          onChange: (checked) => void patchSettings({ memory: { sharePrivateAcrossChats: checked } }),
        }),
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '10px', alignItems: 'end' } },
          h(ModelSelect, {
            label: '记忆蒸馏总结模型（留空自动跟随默认）',
            provider: data.settings.memory.distillProvider,
            model: data.settings.memory.distillModel,
            models: data.models,
            defaultModel: data.defaultModel,
            currentReasoningEffort: data.settings.memory.distillReasoningEffort || '',
            onReasoningEffortChange: (effort) =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      settings: { ...prev.settings, memory: { ...prev.settings.memory, distillReasoningEffort: effort } },
                    }
                  : prev,
              ),
            onChange: (provider, model) =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      settings: {
                        ...prev.settings,
                        memory: { ...prev.settings.memory, distillProvider: provider, distillModel: model },
                      },
                    }
                  : prev,
              ),
          }),
          h(ReasoningEffortSelect, {
            label: '蒸馏模型思考等级',
            provider: data.settings.memory.distillProvider,
            model: data.settings.memory.distillModel,
            reasoningEffort: data.settings.memory.distillReasoningEffort || '',
            models: data.models,
            defaultModel: data.defaultModel,
            onChange: (effort) =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      settings: { ...prev.settings, memory: { ...prev.settings.memory, distillReasoningEffort: effort } },
                    }
                  : prev,
              ),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              onClick: () =>
                void patchSettings({
                  memory: {
                    distillProvider: data.settings.memory.distillProvider,
                    distillModel: data.settings.memory.distillModel,
                    distillReasoningEffort: data.settings.memory.distillReasoningEffort || '',
                  },
                }),
            },
            '保存模型',
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h('h3', { className: 'dfy-card-title' }, '检索与手动维护长期记忆'),
        h(
          'div',
          { className: 'dfy-row' },
          h('input', {
            type: 'text',
            className: 'dfy-input',
            style: { flex: 1 },
            placeholder: '按中文关键词搜索记忆（如：咖啡、周五、约定）...',
            value: memQuery,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setMemQuery(e.target.value),
          }),
          h('button', { type: 'button', className: 'dfy-btn dfy-btn-secondary', onClick: () => void refreshMemoryData(memQuery) }, '搜索'),
        ),
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'select',
            {
              className: 'dfy-select',
              style: { width: '132px' },
              value: newMemKind,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setNewMemKind(e.target.value),
            },
            h('option', { value: 'fact' }, '事实 (fact)'),
            h('option', { value: 'preference' }, '偏好 (preference)'),
            h('option', { value: 'promise' }, '约定 (promise)'),
            h('option', { value: 'experience' }, '经历 (experience)'),
            h('option', { value: 'self_note' }, '随记 (self_note)'),
          ),
          h('input', {
            type: 'text',
            className: 'dfy-input',
            style: { flex: 1 },
            placeholder: '手动添加一条全对话通用的长期记忆...',
            value: newMemContent,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewMemContent(e.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              onClick: async () => {
                if (!newMemContent.trim()) return;
                await apiJson('memories', {
                  method: 'POST',
                  body: { kind: newMemKind, content: newMemContent, audience: 'shared', importance: 4 },
                });
                setNewMemContent('');
                await refreshMemoryData();
                await refreshState();
                flash('已写入长期记忆');
              },
            },
            '添加记忆',
          ),
        ),
        memories.length === 0
          ? h('div', { className: 'dfy-hint' }, '暂无匹配的长期记忆')
          : h(
              'div',
              { className: 'dfy-list' },
              memories.map((m) =>
                h(
                  'div',
                  { key: m.id, className: 'dfy-list-item' },
                  h(
                    'div',
                    { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' } },
                    h(
                      'div',
                      { className: 'dfy-row' },
                      h('span', { className: 'dfy-badge dfy-badge-brand' }, KIND_LABELS[m.kind] || m.kind),
                      h('span', { className: 'dfy-badge' }, m.audience === 'shared' ? '全局共享' : m.audience),
                      m.pinned ? h('span', { className: 'dfy-badge dfy-badge-ok' }, '已置顶') : null,
                    ),
                    h('div', { style: { fontSize: '13px', wordBreak: 'break-word' } }, m.content),
                  ),
                  h(
                    'div',
                    { className: 'dfy-row', style: { flexShrink: 0 } },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dfy-btn dfy-btn-secondary dfy-btn-sm',
                        onClick: async () => {
                          await apiJson(`memories/${encodeURIComponent(m.id)}`, {
                            method: 'PATCH',
                            body: { pinned: !m.pinned },
                          });
                          await refreshMemoryData();
                        },
                      },
                      m.pinned ? '取消置顶' : '置顶',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                        onClick: async () => {
                          await apiJson(`memories/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
                          await refreshMemoryData();
                          await refreshState();
                        },
                      },
                      '遗忘',
                    ),
                  ),
                ),
              ),
            ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '人物档案与多端身份关联'),
          h('p', { className: 'dfy-card-desc' }, '如果同一位朋友在群聊和私聊里的 OpenID 不同，可在此把它们合并到同一人名下'),
        ),
        h(
          'div',
          { style: { display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px' } },
          h(
            'select',
            { className: 'dfy-select', value: mergeTargetId, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setMergeTargetId(e.target.value) },
            h('option', { value: '' }, '选择保留的主档案...'),
            people.map((p) => h('option', { key: p.id, value: p.id }, `${p.displayName} (${p.id})`)),
          ),
          h(
            'select',
            { className: 'dfy-select', value: mergeSourceId, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setMergeSourceId(e.target.value) },
            h('option', { value: '' }, '选择要并入的重复档案...'),
            people.map((p) => h('option', { key: p.id, value: p.id }, `${p.displayName} (${p.id})`)),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary',
              onClick: async () => {
                if (!mergeTargetId || !mergeSourceId) return;
                await apiJson('people/merge', {
                  method: 'POST',
                  body: { targetId: mergeTargetId, sourceId: mergeSourceId },
                });
                setMergeSourceId('');
                await refreshMemoryData();
                await refreshState();
                flash('人物身份已关联合并');
              },
            },
            '合并同一人',
          ),
        ),
        people.length === 0
          ? h('div', { className: 'dfy-hint' }, '还没有记录任何人物，开始聊天后会自动建立档案')
          : h(
              'div',
              { className: 'dfy-list' },
              people.map((p) =>
                h(
                  'div',
                  { key: p.id, className: 'dfy-list-item' },
                  h(
                    'div',
                    null,
                    h(
                      'div',
                      { className: 'dfy-row' },
                      h('strong', null, p.displayName),
                      h('span', { className: 'dfy-badge' }, p.relationship || '朋友'),
                      h('span', { className: 'dfy-hint' }, `关联身份 ${p.identities?.length ?? 1} 个`),
                    ),
                    h('div', { className: 'dfy-hint', style: { marginTop: '3px' } }, p.impression || '暂无印象评价'),
                  ),
                ),
              ),
            ),
      ),
      episodes.length > 0
        ? h(
            'div',
            { className: 'dfy-card' },
            h('h3', { className: 'dfy-card-title' }, '最近对话情节流'),
            h(
              'div',
              { className: 'dfy-list' },
              episodes.slice(0, 15).map((ep) =>
                h(
                  'div',
                  { key: ep.id, className: 'dfy-list-item' },
                  h(
                    'div',
                    { style: { flex: 1 } },
                    h('span', { className: 'dfy-badge', style: { marginRight: '8px' } }, ep.conversationLabel),
                    h('span', null, ep.summary),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                      onClick: async () => {
                        await apiJson(`episodes/${encodeURIComponent(ep.id)}`, { method: 'DELETE' });
                        await refreshMemoryData();
                        await refreshState();
                      },
                    },
                    '移除',
                  ),
                ),
              ),
            ),
          )
        : null,
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '会话翻篇交接备忘（防失忆上下文）'),
            h('p', { className: 'dfy-card-desc' }, '每次定时或手动新开对话前，会把重点提炼到这里并在新会话开头自然衔接'),
          ),
          h('span', { className: 'dfy-badge dfy-badge-brand' }, `${(data.handovers ?? []).length} 份`),
        ),
        !(data.handovers ?? []).length
          ? h('div', { className: 'dfy-hint' }, '暂无交接备忘；群聊或私聊触发翻篇后会在此保留最新衔接重点')
          : h(
              'div',
              { className: 'dfy-list' },
              (data.handovers ?? []).map((ho) =>
                h(
                  'div',
                  { key: ho.conversationKey, className: 'dfy-list-item' },
                  h(
                    'div',
                    { style: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' } },
                    h(
                      'div',
                      { className: 'dfy-row' },
                      h('strong', null, ho.conversationLabel),
                      h('span', { className: 'dfy-badge' }, ho.scope === 'group' ? '群聊' : '私聊'),
                      h('span', { className: 'dfy-hint' }, new Date(ho.rotatedAt).toLocaleString('zh-CN')),
                    ),
                    ho.summary ? h('div', { style: { fontSize: '13px', wordBreak: 'break-word' } }, ho.summary) : null,
                    ho.ongoingTopics.length
                      ? h(
                          'div',
                          { className: 'dfy-row' },
                          ho.ongoingTopics.map((t) => h('span', { key: t, className: 'dfy-badge dfy-badge-brand' }, t)),
                        )
                      : null,
                    ho.openLoops.length
                      ? h('div', { className: 'dfy-hint' }, `待跟进：${ho.openLoops.join('；')}`)
                      : null,
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                      disabled: busy,
                      onClick: async () => {
                        await apiJson(`handovers/${encodeURIComponent(ho.conversationKey)}`, { method: 'DELETE' });
                        await refreshState();
                        flash('已清除该会话的交接备忘');
                      },
                    },
                    '清除',
                  ),
                ),
              ),
            ),
      ),
    );

  const renderLifeTab = () =>
    h(
      'div',
      { className: 'dfy-card' },
      h(
        'div',
        { className: 'dfy-card-head' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '自主生活状态与节律'),
          h('p', { className: 'dfy-card-desc' }, '在独立的纯净会话中自由思考、搜索逛网页、整理心情并按白名单主动问候'),
        ),
        h(
          'span',
          { className: data.life.running ? 'dfy-badge dfy-badge-brand' : data.life.enabled ? 'dfy-badge dfy-badge-ok' : 'dfy-badge' },
          data.life.running ? '活动中' : data.life.enabled ? '待唤醒' : '已关闭',
        ),
      ),
      h(
        'div',
        { className: 'dfy-list-item' },
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('div', null, `上次活动：${data.life.summary || '暂无记录'}`),
          data.life.focus ? h('div', { className: 'dfy-hint' }, `当前关注：${data.life.focus}`) : null,
          h('div', { className: 'dfy-hint' }, `下次唤醒缘由：${data.life.nextWakeReason || '按常规节奏休息后再看'}`),
        ),
        h(
          'div',
          { className: 'dfy-row', style: { flexShrink: 0 } },
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary dfy-btn-sm',
              disabled: busy || data.life.running,
              onClick: async () => {
                setBusy(true);
                try {
                  const res = await apiJson<{ started: boolean; reason?: string }>('life/wake', {
                    method: 'POST',
                    body: { reason: '管理后台手动唤醒' },
                  });
                  await refreshState();
                  if (!res.started) {
                    setError(res.reason || '唤醒自主生活失败');
                  } else {
                    flash('已唤醒自主生活，正在活动中...');
                  }
                } catch (e) {
                  setError(e instanceof Error ? e.message : '唤醒自主生活失败');
                } finally {
                  setBusy(false);
                }
              },
            },
            data.life.running ? '活动中...' : '立即唤醒',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary dfy-btn-sm',
              disabled: busy,
              onClick: async () => {
                await apiJson('life/cancel', { method: 'POST', body: {} });
                await refreshState();
                flash('已暂停当前自主生活任务');
              },
            },
            '停止当前任务',
          ),
        ),
      ),
      data.life.error
        ? h('div', { className: 'dfy-toast dfy-toast-err' }, h('span', null, `最近执行异常：${data.life.error}`))
        : null,
      h(SwitchControl, {
        title: '启用自主生活模式',
        description: '大肥鱼会在休息间隙定时醒来做自己的事，所有经历自动写入统一记忆库',
        checked: data.settings.life.enabled,
        onChange: (checked) => void patchSettings({ life: { enabled: checked } }),
      }),
      h(SwitchControl, {
        title: '自主生活高权限模式（完全权限）',
        description: '开启后自主生活默认以完全权限运行，可调用已安装插件（如云手机/Android）、命令行、工作区文件与子代理；仍禁止直接修改敏感插件配置',
        checked: data.settings.life.fullAccess !== false,
        onChange: (checked) => void patchSettings({ life: { fullAccess: checked } }),
      }),
      h(SwitchControl, {
        title: '允许主动给 QQ 好友/群发消息',
        description: '受限于下方的可联系对象、每日次数上限与安静时段',
        checked: data.settings.life.allowContact,
        onChange: (checked) => void patchSettings({ life: { allowContact: checked } }),
      }),
      h(SwitchControl, {
        title: '默认允许主动联系全部聊过的对象（私聊 / 群聊 / 群内 @ 成员）',
        description: '自动获取所有聊过天的私聊好友、群聊和群内发言成员；可在下方按需单独排除某位对象',
        checked: data.settings.life.contactAllKnown,
        onChange: (checked) => void patchSettings({ life: { contactAllKnown: checked } }),
      }),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '个人兴趣与空闲探索方向'),
        h('textarea', {
          rows: 3,
          className: 'dfy-textarea',
          value: data.settings.life.interests,
          onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
            setData({ ...data, settings: { ...data.settings, life: { ...data.settings.life, interests: e.target.value } } }),
        }),
      ),
      h(
        'div',
        { className: 'dfy-grid-2' },
        h(ModelSelect, {
          label: '自主生活模型（留空自动跟随默认）',
          provider: data.settings.life.provider,
          model: data.settings.life.model,
          models: data.models,
          defaultModel: data.defaultModel,
          currentReasoningEffort: data.settings.life.reasoningEffort || '',
          onReasoningEffortChange: (effort) =>
            setData((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, life: { ...prev.settings.life, reasoningEffort: effort } } } : prev,
            ),
          onChange: (provider, model) =>
            setData((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, life: { ...prev.settings.life, provider, model } } } : prev,
            ),
        }),
        h(ReasoningEffortSelect, {
          label: '自主生活思考等级',
          provider: data.settings.life.provider,
          model: data.settings.life.model,
          reasoningEffort: data.settings.life.reasoningEffort || '',
          models: data.models,
          defaultModel: data.defaultModel,
          onChange: (effort) =>
            setData((prev) =>
              prev ? { ...prev, settings: { ...prev.settings, life: { ...prev.settings.life, reasoningEffort: effort } } } : prev,
            ),
        }),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '自主生活 Agent 预设'),
          h(
            'select',
            {
              className: 'dfy-select',
              value: data.settings.life.preset,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                setData({ ...data, settings: { ...data.settings, life: { ...data.settings.life, preset: e.target.value } } }),
            },
            h('option', { value: '' }, '默认预设（跟随宿主默认）'),
            data.settings.life.preset && !data.presets.some((p) => p.id === data.settings.life.preset)
              ? h('option', { value: data.settings.life.preset }, `${data.settings.life.preset}（当前）`)
              : null,
            data.presets.map((p) =>
              h('option', { key: p.id, value: p.id }, p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id),
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h(
          'div',
          { className: 'dfy-row', style: { justifyContent: 'space-between' } },
          h('label', { className: 'dfy-label' }, '自动发现的聊天对象（私聊 · 群聊 · 群内 @ 成员）'),
          h(
            'span',
            { className: 'dfy-badge' },
            `共 ${(data.contactCandidates ?? []).length} 个 · 可主动联系 ${(data.contactCandidates ?? []).filter((c) => c.lifeAllowed).length} 个`,
          ),
        ),
        !(data.contactCandidates ?? []).length
          ? h('div', { className: 'dfy-hint' }, '暂无聊天记录；收到私聊或群消息后会自动获取并默认允许主动联系。')
          : h(
              'div',
              { className: 'dfy-list', style: { maxHeight: '260px', overflowY: 'auto' } },
              (data.contactCandidates ?? []).map((item) => {
                const blocked = data.settings.life.blockedTargets.includes(item.target);
                const allowedExplicit = data.settings.life.targets.includes(item.target);
                const typeText = item.kind === 'c2c' ? '私聊' : item.kind === 'group' ? '群聊' : '群内 @';
                const typeBadgeClass =
                  item.kind === 'c2c'
                    ? 'dfy-badge dfy-badge-brand'
                    : item.kind === 'group'
                      ? 'dfy-badge dfy-badge-ok'
                      : 'dfy-badge';
                return h(
                  'div',
                  { key: item.target, className: 'dfy-list-item' },
                  h(
                    'div',
                    { style: { flex: 1, minWidth: 0 } },
                    h(
                      'div',
                      { className: 'dfy-row' },
                      h('span', { className: typeBadgeClass }, typeText),
                      h('strong', null, item.label),
                    ),
                    h('div', { className: 'dfy-hint', style: { fontFamily: 'monospace', wordBreak: 'break-all' } }, item.target),
                  ),
                  data.settings.life.contactAllKnown
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: blocked ? 'dfy-btn dfy-btn-secondary dfy-btn-sm' : 'dfy-btn dfy-btn-danger dfy-btn-sm',
                          disabled: busy,
                          onClick: () => {
                            const nextBlocked = blocked
                              ? data.settings.life.blockedTargets.filter((t) => t !== item.target)
                              : [...new Set([...data.settings.life.blockedTargets, item.target])];
                            void patchSettings(
                              { life: { blockedTargets: nextBlocked } },
                              blocked ? `已恢复联系 ${item.label}` : `已排除主动联系 ${item.label}`,
                            );
                          },
                        },
                        blocked ? '已排除（点击恢复）' : '允许联系（点击排除）',
                      )
                    : h(
                        'button',
                        {
                          type: 'button',
                          className: allowedExplicit ? 'dfy-btn dfy-btn-danger dfy-btn-sm' : 'dfy-btn dfy-btn-primary dfy-btn-sm',
                          disabled: busy,
                          onClick: () => {
                            const nextTargets = allowedExplicit
                              ? data.settings.life.targets.filter((t) => t !== item.target)
                              : [...new Set([...data.settings.life.targets, item.target])];
                            void patchSettings(
                              { life: { targets: nextTargets } },
                              allowedExplicit ? `已移除 ${item.label}` : `已允许联系 ${item.label}`,
                            );
                          },
                        },
                        allowedExplicit ? '已允许（点击移除）' : '未启用（点击允许）',
                      ),
                );
              }),
            ),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '额外手动补充目标（可选，逗号分隔）'),
        h('input', {
          type: 'text',
          className: 'dfy-input',
          placeholder: '可选：如 c2c:openId、group:groupId 或 group:groupId@memberOpenId',
          value: data.settings.life.targets.join(', '),
          onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
            setData({
              ...data,
              settings: {
                ...data.settings,
                life: { ...data.settings.life, targets: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) },
              },
            }),
        }),
      ),
      h(
        'div',
        null,
        h(
          'button',
          {
            type: 'button',
            className: 'dfy-btn dfy-btn-primary',
            onClick: () =>
              void patchSettings({
                life: {
                  interests: data.settings.life.interests,
                  targets: data.settings.life.targets,
                  provider: data.settings.life.provider,
                  model: data.settings.life.model,
                  reasoningEffort: data.settings.life.reasoningEffort || '',
                  preset: data.settings.life.preset,
                },
              }),
          },
          '保存自主生活设定',
        ),
      ),
    );

  const renderMemesTab = () =>
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '表情包图库'),
            h('p', { className: 'dfy-card-desc' }, '内置 24 张小鲸鱼日常表情 + 跨会话共享的自学收藏图库'),
          ),
          h('span', { className: 'dfy-badge dfy-badge-brand' }, `共 ${memes.length} 张`),
        ),
        h(
          'div',
          { className: 'dfy-row' },
          h('input', {
            type: 'text',
            className: 'dfy-input',
            style: { flex: 1 },
            placeholder: '按标签过滤（如 happy、daily、sad、shy）',
            value: memeTagFilter,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setMemeTagFilter(e.target.value),
          }),
          h('button', { type: 'button', className: 'dfy-btn dfy-btn-secondary', onClick: () => void refreshMemes() }, '筛选'),
          h(
            'a',
            { className: 'dfy-btn dfy-btn-secondary', href: `${COMPANION_API_PATH}/memes/export-zip`, download: 'feiyu-shared-memes.zip' },
            '导出自藏 ZIP',
          ),
        ),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '上传表情标签'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              value: newMemeTag,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewMemeTag(e.target.value),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '画面配文说明'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '帮助模型按语境搜索发送',
              value: newMemeCaption,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setNewMemeCaption(e.target.value),
            }),
          ),
        ),
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'label',
            { className: 'dfy-btn dfy-btn-primary dfy-file-label' },
            '上传单张表情图',
            h('input', {
              type: 'file',
              accept: 'image/*',
              onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const dataBase64 = await fileToBase64(file);
                await apiJson('memes/upload', {
                  method: 'POST',
                  body: { dataBase64, fileName: file.name, tag: newMemeTag, caption: newMemeCaption },
                });
                await refreshMemes();
                flash('表情包已上传到共享图库');
              },
            }),
          ),
          h(
            'label',
            { className: 'dfy-btn dfy-btn-secondary dfy-file-label' },
            '从 ZIP 批量导入',
            h('input', {
              type: 'file',
              accept: '.zip',
              onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const dataBase64 = await fileToBase64(file);
                const r = await apiJson<{ imported: number }>('memes/import-zip', {
                  method: 'POST',
                  body: { dataBase64, defaultTag: newMemeTag },
                });
                await refreshMemes();
                flash(`已从 ZIP 导入 ${r.imported} 张表情`);
              },
            }),
          ),
        ),
        h(
          'div',
          { className: 'dfy-meme-grid' },
          memes.slice(0, 60).map((m) =>
            h(
              'div',
              { key: m.id, className: 'dfy-meme-card' },
              h('img', {
                className: 'dfy-meme-thumb',
                src: `${COMPANION_API_PATH}/media?path=${encodeURIComponent(m.filePath)}`,
                alt: m.caption || m.fileName,
              }),
              h('div', { className: 'dfy-between' }, h('span', { className: 'dfy-badge' }, m.tag), m.source === 'shared' ? h('span', { className: 'dfy-badge dfy-badge-ok' }, '自藏') : null),
              h('div', { className: 'dfy-hint', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, m.caption || m.fileName),
              m.source === 'shared'
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                      onClick: async () => {
                        await apiJson(`memes/${encodeURIComponent(m.id)}`, { method: 'DELETE' });
                        await refreshMemes();
                      },
                    },
                    '删除',
                  )
                : null,
            ),
          ),
        ),
      ),
    );

  const renderSpeechTab = () => {
    const activeProvider = data.settings.speech.provider;
    const activeCfg = data.settings.speech[activeProvider];
    const providerVoices = (data.voices ?? []).filter((v) => v.provider === activeProvider);
    const voiceGroups = new Map<string, Array<{ id: string; name: string }>>();
    for (const v of providerVoices) {
      const grp = v.group || '预设音色';
      const arr = voiceGroups.get(grp) ?? [];
      arr.push(v);
      voiceGroups.set(grp, arr);
    }
    const isKnownPresetVoice = providerVoices.some((v) => v.id === activeCfg.voice);
    const ttsModelOptions = activeProvider === 'minimax' ? MINIMAX_TTS_MODEL_OPTIONS : MIMO_TTS_MODEL_OPTIONS;
    const updateSpeechCfg = (patch: Partial<typeof activeCfg>) =>
      setData({
        ...data,
        settings: {
          ...data.settings,
          speech: {
            ...data.settings.speech,
            [activeProvider]: { ...activeCfg, ...patch },
          },
        },
      });

    return h(
      'div',
      { className: 'dfy-card' },
      h(
        'div',
        { className: 'dfy-card-head' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '语音合成 (TTS) 与入站语音转写 (ASR)'),
          h('p', { className: 'dfy-card-desc' }, '支持 MiMo 与 MiniMax 多音色语音合成，并可自动识别好友发来的 QQ 语音消息'),
        ),
        h(
          'span',
          { className: data.credentials[activeProvider] ? 'dfy-badge dfy-badge-ok' : 'dfy-badge dfy-badge-warn' },
          data.credentials[activeProvider] ? `${activeProvider} 密钥已配` : `${activeProvider} 未配密钥`,
        ),
      ),
      h(SwitchControl, {
        title: '允许发 QQ 语音消息',
        description: '对话时调用 voice_speak 自动按默认声线发送语音（无需手动填复杂参数）',
        checked: data.settings.speech.enabled,
        onChange: (checked) => void patchSettings({ speech: { enabled: checked } }),
      }),
      h(SwitchControl, {
        title: '自动转写好友发来的语音消息',
        description: '优先读取 QQ 内置语音转文字，缺失时下载音频通过 MiMo ASR 转写',
        checked: data.settings.speech.asrEnabled,
        onChange: (checked) => void patchSettings({ speech: { asrEnabled: checked } }),
      }),
      h(
        'div',
        { className: 'dfy-grid-2' },
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '当前语音服务商'),
          h(
            'select',
            {
              className: 'dfy-select',
              value: activeProvider,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                void patchSettings({ speech: { provider: e.target.value } }),
            },
            h('option', { value: 'mimo' }, `MiMo TTS (${data.credentials.mimo ? '已配置密钥' : '未配密钥'})`),
            h('option', { value: 'minimax' }, `MiniMax TTS (${data.credentials.minimax ? '已配置密钥' : '未配密钥'})`),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, `设置 ${activeProvider} API Key`),
          h(
            'div',
            { className: 'dfy-row' },
            h('input', {
              type: 'password',
              className: 'dfy-input',
              style: { flex: 1 },
              placeholder: `输入新的 ${activeProvider} API Key`,
              value: activeProvider === 'mimo' ? apiKeys.mimo : apiKeys.minimax,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setApiKeys({ ...apiKeys, [activeProvider]: e.target.value }),
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-primary',
                onClick: () =>
                  void saveCredential(
                    activeProvider,
                    activeProvider === 'mimo' ? apiKeys.mimo : apiKeys.minimax,
                  ),
              },
              '保存密钥',
            ),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, `预设音色（${providerVoices.length} 种官方音色）`),
          h(
            'select',
            {
              className: 'dfy-select',
              value: isKnownPresetVoice ? activeCfg.voice : '__custom__',
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                if (e.target.value !== '__custom__') updateSpeechCfg({ voice: e.target.value });
              },
            },
            !isKnownPresetVoice
              ? h('option', { value: '__custom__' }, `自定义音色 (${activeCfg.voice})`)
              : null,
            [...voiceGroups.entries()].map(([grpName, items]) =>
              h(
                'optgroup',
                { key: grpName, label: grpName },
                items.map((v) => h('option', { key: v.id, value: v.id }, `${v.name} (${v.id})`)),
              ),
            ),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '当前音色 ID（支持填写自定义 / 复刻音色）'),
          h('input', {
            type: 'text',
            className: 'dfy-input',
            placeholder: activeProvider === 'minimax' ? '例如 female-shaonv' : '例如 冰糖 / mimo_default',
            value: activeCfg.voice,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateSpeechCfg({ voice: e.target.value }),
          }),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '语音合成模型'),
          h(
            'select',
            {
              className: 'dfy-select',
              value: activeCfg.model,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => updateSpeechCfg({ model: e.target.value }),
            },
            !(ttsModelOptions as readonly string[]).includes(activeCfg.model)
              ? h('option', { value: activeCfg.model }, activeCfg.model)
              : null,
            ttsModelOptions.map((m) => h('option', { key: m, value: m }, m)),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '默认语速'),
          h(
            'select',
            {
              className: 'dfy-select',
              value: String(activeCfg.speed),
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) => updateSpeechCfg({ speed: Number(e.target.value) }),
            },
            !SPEECH_SPEED_OPTIONS.includes(activeCfg.speed as (typeof SPEECH_SPEED_OPTIONS)[number])
              ? h('option', { value: String(activeCfg.speed) }, `${activeCfg.speed}x`)
              : null,
            SPEECH_SPEED_OPTIONS.map((sp) => h('option', { key: String(sp), value: String(sp) }, `${sp}x`)),
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '默认语气 / 风格提示（可选）'),
        h('input', {
          type: 'text',
          className: 'dfy-input',
          placeholder: activeProvider === 'minimax' ? 'MiniMax 情绪关键词（如 happy / gentle）或留空' : '如：开心、温柔、俏皮、悄悄话（留空按自然语气）',
          value: activeCfg.emotion ?? '',
          onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateSpeechCfg({ emotion: e.target.value }),
        }),
      ),
      h(
        'div',
        { className: 'dfy-row' },
        h(
          'button',
          {
            type: 'button',
            className: 'dfy-btn dfy-btn-primary',
            disabled: busy,
            onClick: () =>
              void patchSettings(
                {
                  speech: {
                    [activeProvider]: {
                      model: activeCfg.model,
                      voice: activeCfg.voice.trim() || (activeProvider === 'minimax' ? 'female-shaonv' : 'mimo_default'),
                      speed: activeCfg.speed,
                      ...(activeCfg.emotion?.trim() ? { emotion: activeCfg.emotion.trim() } : { emotion: '' }),
                    },
                  },
                },
                '语音音色与参数已保存',
              ),
          },
          '保存语音配置',
        ),
      ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '试听文本（使用上方当前选定音色与语速试听）'),
        h(
          'div',
          { className: 'dfy-row' },
          h('input', {
            type: 'text',
            className: 'dfy-input',
            style: { flex: 1 },
            value: ttsPreviewText,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTtsPreviewText(e.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary',
              onClick: async () => {
                try {
                  const res = await apiJson<{ audioDataUrl: string }>('speech/preview', {
                    method: 'POST',
                    body: {
                      text: ttsPreviewText,
                      provider: activeProvider,
                      model: activeCfg.model,
                      voice: activeCfg.voice,
                      speed: activeCfg.speed,
                      emotion: activeCfg.emotion,
                    },
                  });
                  setTtsAudioUrl(res.audioDataUrl);
                  flash('试听音频已生成');
                } catch (e) {
                  setError(e instanceof Error ? e.message : '生成试听失败');
                }
              },
            },
            '生成试听',
          ),
        ),
      ),
      ttsAudioUrl ? h('audio', { controls: true, src: ttsAudioUrl, style: { width: '100%' } }) : null,
    );
  };

  const renderCreativeTab = () => {
    const imgCfg = data.settings.images;
    const updateImg = (partial: Partial<StateResponse['settings']['images']>) =>
      setData({ ...data, settings: { ...data.settings, images: { ...imgCfg, ...partial } } });
    const imgSpec = resolveImageModelSpec(imgCfg.model);
    const isKnownModel = IMAGE_MODEL_SPECS.some(
      (s) => s.id === imgCfg.model || s.aliases?.includes(imgCfg.model),
    );
    const modelGroups = [...new Set(IMAGE_MODEL_SPECS.map((s) => s.group))];
    const sizeInList = imgSpec.sizes.includes(imgCfg.size);
    const effectiveFormat = imgSpec.supportsOutputFormat ? imgCfg.outputFormat : 'png';
    const isGif = imgSpec.supportsOutputFormat && effectiveFormat === 'gif';
    const isSvg = imgSpec.supportsOutputFormat && effectiveFormat === 'svg';

    return h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, 'ApiMart 创意生图与自拍'),
            h('p', { className: 'dfy-card-desc' }, '支持 Nano Banana 2.1 / Flash 3.1 / Lite 与 GPT-Image 2.6 全系列模型，按所选模型自动切换专属参数'),
          ),
          h(
            'span',
            { className: data.credentials.apimart ? 'dfy-badge dfy-badge-ok' : 'dfy-badge dfy-badge-warn' },
            data.credentials.apimart ? `密钥已配置 · ${imgCfg.model}` : '未配置密钥',
          ),
        ),
        h(SwitchControl, {
          title: '启用创意生图与自拍能力',
          description: '开启后对话及自主生活可调用 image_generate 生成图片或参考人设形象自拍',
          checked: imgCfg.enabled,
          onChange: (checked) => void patchSettings({ images: { enabled: checked } }),
        }),
        h(
          'div',
          { className: 'dfy-row' },
          h('input', {
            type: 'password',
            className: 'dfy-input',
            style: { flex: 1 },
            placeholder: '输入 ApiMart API Key',
            value: apiKeys.apimart,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setApiKeys({ ...apiKeys, apimart: e.target.value }),
          }),
          h('button', { type: 'button', className: 'dfy-btn dfy-btn-primary', onClick: () => void saveCredential('apimart', apiKeys.apimart) }, '保存密钥'),
        ),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '生图模型'),
            h(
              'select',
              {
                className: 'dfy-select',
                value: isKnownModel ? imgSpec.id : '__custom__',
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    updateImg({ model: isKnownModel ? '' : imgCfg.model });
                    return;
                  }
                  const nextSpec = resolveImageModelSpec(val);
                  const nextRes = nextSpec.resolutions.includes(imgCfg.resolution)
                    ? imgCfg.resolution
                    : (nextSpec.resolutions.includes('1K') ? '1K' : nextSpec.resolutions[0]!);
                  const nextN = Math.min(nextSpec.maxN, Math.max(1, imgCfg.n || 1));
                  const nextSize = nextSpec.sizes.includes(imgCfg.size) ? imgCfg.size : 'auto';
                  const nextFmt = nextSpec.supportsOutputFormat ? imgCfg.outputFormat : 'png';
                  updateImg({
                    model: val,
                    resolution: nextRes,
                    n: nextN,
                    size: nextSize,
                    outputFormat: nextFmt,
                  });
                },
              },
              modelGroups.map((grp) =>
                h(
                  'optgroup',
                  { key: grp, label: grp },
                  IMAGE_MODEL_SPECS.filter((s) => s.group === grp).map((s) =>
                    h('option', { key: s.id, value: s.id }, `${s.label} (${s.id})`),
                  ),
                ),
              ),
              h('option', { value: '__custom__' }, '自定义模型 ID...'),
            ),
            h('span', { className: 'dfy-hint' }, imgSpec.description),
          ),
          !isKnownModel
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '自定义模型 ID'),
                h('input', {
                  type: 'text',
                  className: 'dfy-input',
                  placeholder: '例如 gemini-3.1-flash-image-preview',
                  value: imgCfg.model,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ model: e.target.value }),
                }),
              )
            : h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'ApiMart 接口地址'),
                h('input', {
                  type: 'text',
                  className: 'dfy-input',
                  placeholder: 'https://api.apimart.ai',
                  value: imgCfg.baseUrl,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ baseUrl: e.target.value }),
                }),
              ),
          !isKnownModel
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'ApiMart 接口地址'),
                h('input', {
                  type: 'text',
                  className: 'dfy-input',
                  placeholder: 'https://api.apimart.ai',
                  value: imgCfg.baseUrl,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ baseUrl: e.target.value }),
                }),
              )
            : null,
          imgSpec.supportsVersion
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'GPT-Image 版本 (version)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.version,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ version: e.target.value as ImageGptVersion }),
                  },
                  h('option', { value: 'flare' }, 'Flare（默认 · 速度优先）'),
                  h('option', { value: 'sunburst' }, 'Sunburst（精细构图与编辑）'),
                ),
              )
            : null,
          imgSpec.supportsOutputFormat
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '输出格式 (output_format)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.outputFormat,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ outputFormat: e.target.value as ImageOutputFormat }),
                  },
                  h('option', { value: 'png' }, 'PNG（默认无损，支持透明背景）'),
                  h('option', { value: 'jpeg' }, 'JPEG（体积更小，可设压缩质量）'),
                  h('option', { value: 'webp' }, 'WebP（支持透明与压缩）'),
                  h('option', { value: 'gif' }, 'GIF 动图'),
                  h('option', { value: 'svg' }, 'SVG 矢量图（2.6 支持）'),
                ),
              )
            : null,
          !isGif
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '画面比例 / 尺寸 (size)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: sizeInList ? imgCfg.size : '__pixel__',
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                      const val = e.target.value;
                      if (val === '__pixel__') {
                        updateImg({ size: sizeInList ? '1024x1024' : imgCfg.size });
                      } else {
                        updateImg({ size: val });
                      }
                    },
                  },
                  imgSpec.sizes.map((s) =>
                    h('option', { key: s, value: s }, s === 'auto' ? 'auto（自动比例）' : s),
                  ),
                  imgSpec.allowExactPixelSize ? h('option', { value: '__pixel__' }, '精确像素（如 1600x1200）') : null,
                ),
                imgSpec.allowExactPixelSize && !sizeInList
                  ? h('input', {
                      type: 'text',
                      className: 'dfy-input',
                      placeholder: '宽x高（需为16倍数，如 1600x1200）',
                      value: imgCfg.size,
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ size: e.target.value }),
                    })
                  : null,
              )
            : imgSpec.family === 'gpt-image-2.6'
              ? h(
                  'div',
                  { className: 'dfy-field' },
                  h('label', { className: 'dfy-label' }, 'GIF 单帧像素尺寸 (size，auto=512x512)'),
                  h('input', {
                    type: 'text',
                    className: 'dfy-input',
                    placeholder: 'auto 或 512x512 / 768x768',
                    value: imgCfg.size === 'auto' || /^\d+x\d+$/i.test(imgCfg.size) ? imgCfg.size : 'auto',
                    onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ size: e.target.value }),
                  }),
                )
              : null,
          !isGif
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '分辨率档位 (resolution)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    disabled: imgSpec.resolutions.length <= 1,
                    value: imgSpec.resolutions.includes(imgCfg.resolution) ? imgCfg.resolution : imgSpec.resolutions[0]!,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ resolution: e.target.value as ImageResolution }),
                  },
                  imgSpec.resolutions.map((r) => h('option', { key: r, value: r }, r)),
                ),
                imgSpec.family === 'gemini-flash-lite'
                  ? h('span', { className: 'dfy-hint' }, 'Lite 模型仅支持 1K 分辨率')
                  : null,
              )
            : null,
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, `单次生成张数 (n，上限 ${isSvg ? 1 : imgSpec.maxN})`),
            h('input', {
              type: 'number',
              min: 1,
              max: isSvg ? 1 : imgSpec.maxN,
              disabled: imgSpec.maxN <= 1 || isSvg,
              className: 'dfy-input',
              value: Math.min(isSvg ? 1 : imgSpec.maxN, Math.max(1, imgCfg.n || 1)),
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateImg({ n: Math.max(1, Math.min(imgSpec.maxN, Number(e.target.value) || 1)) }),
            }),
          ),
          imgSpec.supportsQuality
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '渲染质量 (quality)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.quality,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ quality: e.target.value as ImageQuality }),
                  },
                  h('option', { value: 'auto' }, 'auto（自动）'),
                  h('option', { value: 'low' }, 'low（快速）'),
                  h('option', { value: 'medium' }, 'medium（均衡）'),
                  h('option', { value: 'high' }, 'high（高精细）'),
                  h('option', { value: 'xhigh' }, 'xhigh（极高）'),
                  h('option', { value: 'max' }, 'max（最高）'),
                ),
              )
            : null,
          imgSpec.supportsComplexity
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '规划复杂度 (complexity)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.complexity,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ complexity: e.target.value as ImageComplexity }),
                  },
                  h('option', { value: '' }, '默认（不下发）'),
                  h('option', { value: 'low' }, 'low（简洁/微调）'),
                  h('option', { value: 'medium' }, 'medium（适中）'),
                  h('option', { value: 'high' }, 'high（复杂文字/构图）'),
                ),
              )
            : null,
          imgSpec.supportsBackground
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '背景模式 (background)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.background,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ background: e.target.value as ImageBackground }),
                  },
                  h('option', { value: 'auto' }, 'auto（自动）'),
                  h('option', { value: 'opaque' }, 'opaque（不透明）'),
                  h('option', { value: 'transparent' }, 'transparent（透明，PNG/WebP/SVG适用）'),
                ),
              )
            : null,
          imgSpec.supportsOutputCompression && (effectiveFormat === 'jpeg' || effectiveFormat === 'webp')
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '压缩质量 (output_compression，0-100)'),
                h('input', {
                  type: 'number',
                  min: 0,
                  max: 100,
                  className: 'dfy-input',
                  value: imgCfg.outputCompression,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateImg({ outputCompression: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }),
                }),
              )
            : null,
          imgSpec.supportsModeration
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '审核强度 (moderation)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.moderation,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ moderation: e.target.value as ImageModeration }),
                  },
                  h('option', { value: 'low' }, 'low（宽松，默认）'),
                  h('option', { value: 'auto' }, 'auto（标准）'),
                ),
              )
            : null,
          imgSpec.supportsGifParams && isGif
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'GIF 帧数 (frame_count，2-16)'),
                h('input', {
                  type: 'number',
                  min: 2,
                  max: 16,
                  className: 'dfy-input',
                  value: imgCfg.frameCount,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateImg({ frameCount: Math.max(2, Math.min(16, Number(e.target.value) || 9)) }),
                }),
              )
            : null,
          imgSpec.supportsGifParams && isGif
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'GIF 每帧时长 (frame_duration_ms)'),
                h('input', {
                  type: 'number',
                  min: 20,
                  max: 5000,
                  step: 10,
                  className: 'dfy-input',
                  value: imgCfg.frameDurationMs,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateImg({ frameDurationMs: Math.max(20, Math.min(5000, Number(e.target.value) || 200)) }),
                }),
              )
            : null,
          imgSpec.supportsSvgParams && isSvg
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'SVG 编写文本模型 (svg.model)'),
                h('input', {
                  type: 'text',
                  className: 'dfy-input',
                  placeholder: '如 gpt-5.4-mini / gpt-5.6-sol / gpt-4.1-mini',
                  value: imgCfg.svgModel,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => updateImg({ svgModel: e.target.value }),
                }),
              )
            : null,
          imgSpec.supportsSvgParams && isSvg
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, 'SVG 编写思考深度 (svg.reasoning.effort)'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: imgCfg.svgReasoningEffort,
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateImg({ svgReasoningEffort: e.target.value as ImageSvgReasoningEffort }),
                  },
                  h('option', { value: '' }, '省略（模型默认）'),
                  h('option', { value: 'none' }, 'none'),
                  h('option', { value: 'minimal' }, 'minimal'),
                  h('option', { value: 'low' }, 'low'),
                  h('option', { value: 'medium' }, 'medium'),
                  h('option', { value: 'high' }, 'high'),
                  h('option', { value: 'xhigh' }, 'xhigh'),
                  h('option', { value: 'max' }, 'max'),
                ),
              )
            : null,
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '异步轮询间隔 (ms，3000-30000)'),
            h('input', {
              type: 'number',
              min: 3000,
              max: 30000,
              step: 500,
              className: 'dfy-input',
              value: imgCfg.pollIntervalMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateImg({ pollIntervalMs: Math.max(3000, Math.min(30000, Number(e.target.value) || 4000)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '最长任务等待 (ms，180000-600000)'),
            h('input', {
              type: 'number',
              min: 180000,
              max: 600000,
              step: 10000,
              className: 'dfy-input',
              value: imgCfg.maxWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateImg({ maxWaitMs: Math.max(180000, Math.min(600000, Number(e.target.value) || 300000)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '每日生图上限 (张)'),
            h('input', {
              type: 'number',
              min: 1,
              max: 1000,
              className: 'dfy-input',
              value: imgCfg.dailyLimit,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateImg({ dailyLimit: Math.max(1, Math.min(1000, Number(e.target.value) || 10)) }),
            }),
          ),
        ),
        h(SwitchControl, {
          title: '提交前执行 NSFW 内容审核 (nsfw_check)',
          description: '关闭可减少额外审核耗时与费用；按需开启',
          checked: imgCfg.nsfwCheck,
          onChange: (checked) => updateImg({ nsfwCheck: checked }),
        }),
        imgSpec.supportsOfficialFallback
          ? h(SwitchControl, {
              title: '失败时回退官方渠道完成 (official_fallback)',
              description: '仅 Ext 版模型可用：Ext 任务失败时自动切官方通道重试并按 token 计费',
              checked: imgCfg.officialFallback,
              onChange: (checked) => updateImg({ officialFallback: checked }),
            })
          : null,
        imgSpec.supportsGoogleSearch
          ? h(SwitchControl, {
              title: '启用 Google 搜索增强 (google_search)',
              description: '生成涉及真实世界人物、地标或时事图时可先联网检索资料',
              checked: imgCfg.googleSearch,
              onChange: (checked) =>
                updateImg({ googleSearch: checked, ...(!checked ? { googleImageSearch: false } : {}) }),
            })
          : null,
        imgSpec.supportsGoogleSearch && imgCfg.googleSearch
          ? h(SwitchControl, {
              title: '启用 Google 图片检索参考 (google_image_search)',
              description: '与文字搜索增强配合使用，抓取网络视觉参考辅助生图',
              checked: imgCfg.googleImageSearch,
              onChange: (checked) => updateImg({ googleImageSearch: checked }),
            })
          : null,
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              disabled: busy,
              onClick: () =>
                void patchSettings(
                  {
                    images: {
                      baseUrl: imgCfg.baseUrl,
                      model: imgCfg.model.trim() || 'gemini-3.1-flash-image-preview',
                      size: imgCfg.size,
                      resolution: imgCfg.resolution,
                      n: imgCfg.n,
                      nsfwCheck: imgCfg.nsfwCheck,
                      officialFallback: imgCfg.officialFallback,
                      googleSearch: imgCfg.googleSearch,
                      googleImageSearch: imgCfg.googleImageSearch,
                      version: imgCfg.version,
                      quality: imgCfg.quality,
                      outputFormat: imgCfg.outputFormat,
                      outputCompression: imgCfg.outputCompression,
                      background: imgCfg.background,
                      moderation: imgCfg.moderation,
                      complexity: imgCfg.complexity,
                      frameCount: imgCfg.frameCount,
                      frameDurationMs: imgCfg.frameDurationMs,
                      svgModel: imgCfg.svgModel,
                      svgReasoningEffort: imgCfg.svgReasoningEffort,
                      pollIntervalMs: imgCfg.pollIntervalMs,
                      maxWaitMs: imgCfg.maxWaitMs,
                      dailyLimit: imgCfg.dailyLimit,
                    },
                  },
                  '生图模型与参数已保存',
                ),
            },
            '保存生图配置',
          ),
        ),
        h(
          'div',
          { className: 'dfy-field', style: { borderTop: '1px solid var(--dfy-border, #e5e7eb)', paddingTop: '12px' } },
          h('label', { className: 'dfy-label' }, '快速测试当前模型与参数'),
          h(
            'div',
            { className: 'dfy-row' },
            h('input', {
              type: 'text',
              className: 'dfy-input',
              style: { flex: 1 },
              placeholder: '输入测试生图提示词...',
              value: imgTestPrompt,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setImgTestPrompt(e.target.value),
            }),
            h(
              'label',
              { className: 'dfy-row', style: { fontSize: '12px', cursor: 'pointer', gap: '4px' } },
              h('input', {
                type: 'checkbox',
                checked: imgTestSelfPortrait,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) => setImgTestSelfPortrait(e.target.checked),
              }),
              '参考人设自拍',
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-secondary',
                disabled: busy || !data.credentials.apimart,
                onClick: async () => {
                  setBusy(true);
                  setError('');
                  try {
                    const res = await apiJson<{ item: { fileName: string }; items: Array<{ fileName: string }> }>('images/generate', {
                      method: 'POST',
                      body: {
                        prompt: imgTestPrompt,
                        selfPortrait: imgTestSelfPortrait,
                        baseUrl: imgCfg.baseUrl,
                        model: imgCfg.model.trim() || 'gemini-3.1-flash-image-preview',
                        size: imgCfg.size,
                        resolution: imgCfg.resolution,
                        n: imgCfg.n,
                        nsfwCheck: imgCfg.nsfwCheck,
                        officialFallback: imgCfg.officialFallback,
                        googleSearch: imgCfg.googleSearch,
                        googleImageSearch: imgCfg.googleImageSearch,
                        version: imgCfg.version,
                        quality: imgCfg.quality,
                        outputFormat: imgCfg.outputFormat,
                        outputCompression: imgCfg.outputCompression,
                        background: imgCfg.background,
                        moderation: imgCfg.moderation,
                        complexity: imgCfg.complexity,
                        frameCount: imgCfg.frameCount,
                        frameDurationMs: imgCfg.frameDurationMs,
                        svgModel: imgCfg.svgModel,
                        svgReasoningEffort: imgCfg.svgReasoningEffort,
                      },
                    });
                    await refreshCreative();
                    flash(`测试生图成功（共 ${res.items?.length ?? 1} 张）`);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : '测试生图失败');
                  } finally {
                    setBusy(false);
                  }
                },
              },
              busy ? '生成中...' : '测试生图',
            ),
          ),
        ),
        images.length > 0
          ? h(
              'div',
              { className: 'dfy-meme-grid' },
              images.slice(0, 8).map((img) =>
                h(
                  'div',
                  { key: img.fileName, className: 'dfy-meme-card' },
                  h('img', {
                    className: 'dfy-meme-thumb',
                    src: `${COMPANION_API_PATH}/media?path=${encodeURIComponent(img.filePath)}`,
                    alt: img.prompt || img.fileName,
                  }),
                  h('div', { className: 'dfy-hint', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, img.prompt || img.fileName),
                ),
              ),
            )
          : h('div', { className: 'dfy-hint' }, '暂无生成图片记录'),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, 'Cloudflare 云端浏览与临时网页部署'),
            h('p', { className: 'dfy-card-desc' }, '配置 Account ID 与 Workers 子域名即可渲染动态网页并发布短链预览页'),
          ),
          h(
            'span',
            {
              className:
                data.credentials.cloudflare && data.settings.browser.accountId.trim()
                  ? 'dfy-badge dfy-badge-ok'
                  : 'dfy-badge dfy-badge-warn',
            },
            data.credentials.cloudflare && data.settings.browser.accountId.trim()
              ? 'Cloudflare 已就绪'
              : '未配置 Cloudflare（网页读取自动降级本地抓取）',
          ),
        ),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, 'Cloudflare Account ID'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '例如 32 位账户 ID',
              value: data.settings.browser.accountId,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setData({ ...data, settings: { ...data.settings, browser: { ...data.settings.browser, accountId: e.target.value } } }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, 'Workers 子域名称'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '例如 my-subdomain（不含 .workers.dev）',
              value: data.settings.deployments.workersSubdomain,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                setData({ ...data, settings: { ...data.settings, deployments: { ...data.settings.deployments, workersSubdomain: e.target.value } } }),
            }),
          ),
        ),
        h(
          'div',
          { className: 'dfy-row' },
          h('input', {
            type: 'password',
            className: 'dfy-input',
            style: { flex: 1 },
            placeholder: '输入 Cloudflare API Token',
            value: apiKeys.cloudflare,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setApiKeys({ ...apiKeys, cloudflare: e.target.value }),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary',
              disabled: busy,
              onClick: async () => {
                setBusy(true);
                setError('');
                try {
                  if (apiKeys.cloudflare.trim()) {
                    await apiJson('credential', {
                      method: 'POST',
                      body: { provider: 'cloudflare', value: apiKeys.cloudflare.trim() },
                    });
                    setApiKeys({ ...apiKeys, cloudflare: '' });
                  }
                  const accountId = data.settings.browser.accountId.trim();
                  const workersSubdomain = data.settings.deployments.workersSubdomain.trim();
                  await apiJson('settings', {
                    method: 'PATCH',
                    body: {
                      patch: {
                        browser: { enabled: true, accountId },
                        deployments: { enabled: Boolean(accountId && workersSubdomain), workersSubdomain },
                      },
                    },
                  });
                  await refreshState();
                  flash('Cloudflare Token 与参数已保存');
                } catch (e) {
                  setError(e instanceof Error ? e.message : '保存 Cloudflare 配置失败');
                } finally {
                  setBusy(false);
                }
              },
            },
            '保存 Token',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              disabled: busy,
              onClick: async () => {
                setBusy(true);
                setError('');
                try {
                  if (apiKeys.cloudflare.trim()) {
                    await apiJson('credential', {
                      method: 'POST',
                      body: { provider: 'cloudflare', value: apiKeys.cloudflare.trim() },
                    });
                    setApiKeys({ ...apiKeys, cloudflare: '' });
                  }
                  await apiJson('settings', {
                    method: 'PATCH',
                    body: {
                      patch: {
                        browser: { enabled: true, accountId: data.settings.browser.accountId.trim() },
                        deployments: {
                          enabled: true,
                          workersSubdomain: data.settings.deployments.workersSubdomain.trim(),
                        },
                      },
                    },
                  });
                  await refreshState();
                  flash('Cloudflare 配置已保存并启用');
                } catch (e) {
                  setError(e instanceof Error ? e.message : '保存 Cloudflare 配置失败');
                } finally {
                  setBusy(false);
                }
              },
            },
            '保存配置并启用',
          ),
        ),
        deployments.length > 0
          ? h(
              'div',
              { className: 'dfy-list' },
              deployments.map((d) =>
                h(
                  'div',
                  { key: d.id, className: 'dfy-list-item' },
                  h('a', { href: d.url, target: '_blank', rel: 'noreferrer', style: { color: 'var(--dfy-accent, #2563eb)' } }, `${d.title} (${d.url})`),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                      onClick: async () => {
                        await apiJson(`deployments/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
                        await refreshCreative();
                      },
                    },
                    '下线',
                  ),
                ),
              ),
            )
          : null,
      ),
    );
  };

  const renderQqTab = () => {
    const chatCfg = data.settings.chat ?? {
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
    };
    const updateChat = (partial: Partial<StateResponse['settings']['chat']>) =>
      setData({ ...data, settings: { ...data.settings, chat: { ...chatCfg, ...partial } } });

    const rot = data.settings.rotation;
    const updateRot = (partial: Partial<StateResponse['settings']['rotation']>) =>
      setData({ ...data, settings: { ...data.settings, rotation: { ...rot, ...partial } } });
    const rotStatusBadge = !rot.enabled
      ? '已关闭'
      : rot.mode === 'daily'
        ? `已开启 · 每日 ${String(rot.dailyHour).padStart(2, '0')}:00`
        : `已开启 · 群聊每 ${rot.groupIntervalHours} 小时`;

    return h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(BindPage, { onBound: () => void refreshState() }),
      h(ConfigPanel, { models: data.models, defaultModel: data.defaultModel, presets: data.presets }),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '消息聚合防连发（防逐条回复）'),
            h('p', { className: 'dfy-card-desc' }, '群友或好友连续快速发送多条消息时，自动等待话音落下后合并成一轮再回复'),
          ),
          h(
            'span',
            { className: 'dfy-badge dfy-badge-brand' },
            `群聊 ${(chatCfg.groupWaitMs / 1000).toFixed(1)}s · @ ${(chatCfg.groupMentionWaitMs / 1000).toFixed(1)}s`,
          ),
        ),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '群聊普通消息等待 (ms，0-15000)'),
            h('input', {
              type: 'number',
              min: 0,
              max: 15000,
              step: 100,
              className: 'dfy-input',
              value: chatCfg.groupWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateChat({ groupWaitMs: Math.max(0, Math.min(15000, Number(e.target.value) || 0)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '群聊 @机器人 等待 (ms，0-15000)'),
            h('input', {
              type: 'number',
              min: 0,
              max: 15000,
              step: 100,
              className: 'dfy-input',
              value: chatCfg.groupMentionWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateChat({ groupMentionWaitMs: Math.max(0, Math.min(15000, Number(e.target.value) || 0)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '群聊最长等待上限 (ms，500-30000)'),
            h('input', {
              type: 'number',
              min: 500,
              max: 30000,
              step: 500,
              className: 'dfy-input',
              value: chatCfg.groupMaxWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateChat({ groupMaxWaitMs: Math.max(500, Math.min(30000, Number(e.target.value) || 500)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '私聊连发等待 (ms，0-15000)'),
            h('input', {
              type: 'number',
              min: 0,
              max: 15000,
              step: 100,
              className: 'dfy-input',
              value: chatCfg.c2cWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateChat({ c2cWaitMs: Math.max(0, Math.min(15000, Number(e.target.value) || 0)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '私聊最长等待上限 (ms，500-30000)'),
            h('input', {
              type: 'number',
              min: 500,
              max: 30000,
              step: 500,
              className: 'dfy-input',
              value: chatCfg.c2cMaxWaitMs,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateChat({ c2cMaxWaitMs: Math.max(500, Math.min(30000, Number(e.target.value) || 500)) }),
            }),
          ),
        ),
        h(SwitchControl, {
          title: '群聊管理员与普通群友混发时合并为一轮回复',
          description: '开启后在同一等待窗口内混发的消息会按普通权限合并处理（避免反复拆轮回复）；管理员单独发言仍保留完整权限',
          checked: chatCfg.mergeMixedGroupAdmin,
          onChange: (checked) => void patchSettings({ chat: { mergeMixedGroupAdmin: checked } }),
        }),
        h(
          'div',
          { className: 'dfy-grid-2', style: { marginTop: '8px' } },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '群聊触发策略（静默旁听上下文，不乱接话）'),
            h(
              'select',
              {
                className: 'dfy-select',
                value: chatCfg.groupReplyMode ?? 'mention_or_name',
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => {
                  const mode = e.target.value as 'mention_or_name' | 'mention_only' | 'smart_all';
                  updateChat({ groupReplyMode: mode });
                  void patchSettings({ chat: { groupReplyMode: mode } }, '群聊触发策略已更新');
                },
              },
              h('option', { value: 'mention_or_name' }, '@我 / 回复我 / 明确叫名字时响应（推荐）'),
              h('option', { value: 'mention_only' }, '仅 @我 时才触发回复（最安静）'),
              h('option', { value: 'smart_all' }, '旁听全部群消息并由模型自判 chat_skip'),
            ),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '额外触发昵称/别名（空格或逗号分隔，当前昵称默认有效）'),
            h('input', {
              type: 'text',
              className: 'dfy-input',
              placeholder: '例如：小鲸鱼 肥鱼',
              value: (chatCfg.groupTriggerAliases ?? []).join(' '),
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                const aliases = e.target.value
                  .split(/[\s,，]+/u)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 20);
                updateChat({ groupTriggerAliases: aliases });
              },
            }),
          ),
        ),
        h(SwitchControl, {
          title: '群聊允许 ||| 多气泡连发',
          description: '默认关闭，群聊仅发一条完整回复；开启后最多拆为 2 条短气泡',
          checked: Boolean(chatCfg.groupMultiBubble),
          onChange: (checked) => {
            updateChat({ groupMultiBubble: checked });
            void patchSettings({ chat: { groupMultiBubble: checked } }, '群聊多气泡设置已更新');
          },
        }),
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              disabled: busy,
              onClick: () =>
                void patchSettings(
                  {
                    chat: {
                      c2cWaitMs: chatCfg.c2cWaitMs,
                      c2cMaxWaitMs: chatCfg.c2cMaxWaitMs,
                      groupWaitMs: chatCfg.groupWaitMs,
                      groupMentionWaitMs: chatCfg.groupMentionWaitMs,
                      groupMaxWaitMs: chatCfg.groupMaxWaitMs,
                      groupTriggerAliases: chatCfg.groupTriggerAliases ?? [],
                    },
                  },
                  '消息聚合节奏与群聊触发词已保存',
                ),
            },
            '保存聚合节奏',
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '定时新开对话与上下文交接'),
            h('p', { className: 'dfy-card-desc' }, '自动定期新开轻量对话防止群聊上下文爆炸；新开前先蒸馏知识库并生成交接重点，聊天不失忆'),
          ),
          h('span', { className: rot.enabled ? 'dfy-badge dfy-badge-ok' : 'dfy-badge' }, rotStatusBadge),
        ),
        h(SwitchControl, {
          title: '启用自动定时新开对话',
          description: '在空闲间隙或新消息到来前自动翻篇；正在回复时不会强行打断',
          checked: rot.enabled,
          onChange: (checked) => void patchSettings({ rotation: { enabled: checked } }),
        }),
        h(SwitchControl, {
          title: '群聊自动新开对话（推荐开启）',
          description: '群消息多、最容易上下文膨胀，按周期自动归档并开新会话',
          checked: rot.groupEnabled,
          onChange: (checked) => void patchSettings({ rotation: { groupEnabled: checked } }),
        }),
        h(SwitchControl, {
          title: '私聊自动新开对话',
          description: '私聊一般话题延续性强，可按需开启更长周期轮转',
          checked: rot.c2cEnabled,
          onChange: (checked) => void patchSettings({ rotation: { c2cEnabled: checked } }),
        }),
        h(
          'div',
          { className: 'dfy-grid-2' },
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '定时模式'),
            h(
              'select',
              {
                className: 'dfy-select',
                value: rot.mode,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                  updateRot({ mode: e.target.value as 'interval' | 'daily' }),
              },
              h('option', { value: 'interval' }, '按间隔小时自动翻篇（推荐）'),
              h('option', { value: 'daily' }, '每日固定整点自动翻篇'),
            ),
          ),
          rot.mode === 'daily'
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '每日翻篇时间（整点）'),
                h(
                  'select',
                  {
                    className: 'dfy-select',
                    value: String(rot.dailyHour),
                    onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                      updateRot({ dailyHour: Number(e.target.value) }),
                  },
                  Array.from({ length: 24 }, (_, hr) =>
                    h('option', { key: hr, value: String(hr) }, `${String(hr).padStart(2, '0')}:00`),
                  ),
                ),
              )
            : h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '群聊轮转间隔（小时，1-168）'),
                h('input', {
                  type: 'number',
                  min: 1,
                  max: 168,
                  className: 'dfy-input',
                  value: rot.groupIntervalHours,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateRot({ groupIntervalHours: Math.max(1, Math.min(168, Number(e.target.value) || 6)) }),
                }),
              ),
          rot.mode === 'interval'
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '私聊轮转间隔（小时，1-336）'),
                h('input', {
                  type: 'number',
                  min: 1,
                  max: 336,
                  className: 'dfy-input',
                  value: rot.c2cIntervalHours,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateRot({ c2cIntervalHours: Math.max(1, Math.min(336, Number(e.target.value) || 24)) }),
                }),
              )
            : h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '交接保留最近对话轮数（0-20）'),
                h('input', {
                  type: 'number',
                  min: 0,
                  max: 20,
                  className: 'dfy-input',
                  value: rot.keepRecentTurns,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateRot({ keepRecentTurns: Math.max(0, Math.min(20, Number(e.target.value) || 0)) }),
                }),
              ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '单会话消息数安全上限（0 = 不限）'),
            h('input', {
              type: 'number',
              min: 0,
              max: 500,
              className: 'dfy-input',
              value: rot.maxMessages,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateRot({ maxMessages: Math.max(0, Math.min(500, Number(e.target.value) || 0)) }),
            }),
          ),
          h(
            'div',
            { className: 'dfy-field' },
            h('label', { className: 'dfy-label' }, '单会话 Token 安全上限（0 = 不限）'),
            h('input', {
              type: 'number',
              min: 0,
              max: 500000,
              step: 1000,
              className: 'dfy-input',
              value: rot.maxTokens,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                updateRot({ maxTokens: Math.max(0, Math.min(500000, Number(e.target.value) || 0)) }),
            }),
          ),
          rot.mode === 'interval'
            ? h(
                'div',
                { className: 'dfy-field' },
                h('label', { className: 'dfy-label' }, '交接保留最近对话轮数（0-20）'),
                h('input', {
                  type: 'number',
                  min: 0,
                  max: 20,
                  className: 'dfy-input',
                  value: rot.keepRecentTurns,
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                    updateRot({ keepRecentTurns: Math.max(0, Math.min(20, Number(e.target.value) || 0)) }),
                }),
              )
            : null,
        ),
        h(SwitchControl, {
          title: '新开前先将待整理对话蒸馏进长期知识库',
          description: '开启后会把近期对话提取成长期事实、偏好、承诺与人物印象',
          checked: rot.distillBeforeRotate,
          onChange: (checked) => void patchSettings({ rotation: { distillBeforeRotate: checked } }),
        }),
        h(SwitchControl, {
          title: '定时轮转时在 QQ 聊天里发一句轻提示',
          description: '默认关闭静默翻篇，避免在群聊里刷屏打扰群友',
          checked: rot.notifyOnRotate,
          onChange: (checked) => void patchSettings({ rotation: { notifyOnRotate: checked } }),
        }),
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              disabled: busy,
              onClick: () =>
                void patchSettings({
                  rotation: {
                    mode: rot.mode,
                    dailyHour: rot.dailyHour,
                    groupIntervalHours: rot.groupIntervalHours,
                    c2cIntervalHours: rot.c2cIntervalHours,
                    maxMessages: rot.maxMessages,
                    maxTokens: rot.maxTokens,
                    keepRecentTurns: rot.keepRecentTurns,
                  },
                }),
            },
            '保存轮转规则',
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-secondary',
              disabled: busy,
              onClick: async () => {
                setBusy(true);
                try {
                  const res = await apiJson<{ rotatedCount: number }>('conversations/rotate', {
                    method: 'POST',
                    body: { target: 'all' },
                  });
                  await refreshState();
                  flash(`已归档并新开 ${res.rotatedCount} 个活跃会话，重点均已保留`);
                } catch (e) {
                  setError(e instanceof Error ? e.message : '批量新开会话失败');
                } finally {
                  setBusy(false);
                }
              },
            },
            '立即归档并新开全部活跃会话',
          ),
        ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '已接触的 QQ 会话与备注名称'),
            h('p', { className: 'dfy-card-desc' }, '可设置别名，也可随时手动「归档并新开」单个群聊或私聊'),
          ),
          h('span', { className: 'dfy-badge' }, `${data.conversations.length} 个会话`),
        ),
        data.conversations.length === 0
          ? h('div', { className: 'dfy-hint' }, '尚未收到任何 QQ 会话消息')
          : h(
              'div',
              { className: 'dfy-list' },
              data.conversations.map((c) =>
                h(
                  'div',
                  { key: c.key, className: 'dfy-list-item' },
                  h(
                    'div',
                    { style: { flex: 1, minWidth: 0 } },
                    h(
                      'div',
                      { className: 'dfy-row' },
                      h('strong', null, c.alias || c.title || c.target),
                      h('span', { className: c.active ? 'dfy-badge dfy-badge-ok' : 'dfy-badge dfy-badge-warn' }, c.active ? '活跃' : '已退出'),
                      c.activeSession
                        ? h('span', { className: 'dfy-badge dfy-badge-brand' }, `当前 ${c.messageCount ?? 0} 条${(c.tokenCount ?? 0) > 0 ? ` · ${c.tokenCount} tok` : ''}`)
                        : null,
                    ),
                    h('div', { className: 'dfy-hint' }, `${c.target}${c.lastRotatedAt ? ` · 上次翻篇 ${new Date(c.lastRotatedAt).toLocaleString('zh-CN')}` : ''}`),
                    c.handoverSummary
                      ? h('div', { className: 'dfy-hint', style: { marginTop: '2px' } }, `交接：${c.handoverSummary.slice(0, 90)}${c.handoverSummary.length > 90 ? '...' : ''}`)
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'dfy-row', style: { flexShrink: 0 } },
                    h('input', {
                      type: 'text',
                      className: 'dfy-input',
                      style: { width: '150px' },
                      placeholder: '备注别名...',
                      value: aliasDrafts[c.target] ?? '',
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                        setAliasDrafts({ ...aliasDrafts, [c.target]: e.target.value }),
                    }),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dfy-btn dfy-btn-secondary dfy-btn-sm',
                        onClick: async () => {
                          await apiJson('conversations/alias', {
                            method: 'PATCH',
                            body: { target: c.target, alias: aliasDrafts[c.target] || '' },
                          });
                          await refreshState();
                          flash('会话备注已更新');
                        },
                      },
                      '保存备注',
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dfy-btn dfy-btn-primary dfy-btn-sm',
                        disabled: busy,
                        onClick: async () => {
                          setBusy(true);
                          try {
                            await apiJson('conversations/rotate', {
                              method: 'POST',
                              body: { target: c.target },
                            });
                            await refreshState();
                            flash(`已为 ${c.alias || c.title || c.target} 归档重点并新开轻量会话`);
                          } catch (e) {
                            setError(e instanceof Error ? e.message : '新开会话失败');
                          } finally {
                            setBusy(false);
                          }
                        },
                      },
                      '归档并新开',
                    ),
                  ),
                ),
              ),
            ),
      ),
    );
  };

  const renderSecurityTab = () => {
    const admins = data.settings.security.administrators;
    const knownUsers = data.knownUsers ?? [];
    const availableUsers = knownUsers.filter((u) => !admins.includes(u.openId));
    const saveAdmins = (nextList: string[], okText = '管理员名单已更新') => {
      const cleaned = [...new Set(nextList.map((s) => s.trim()).filter(Boolean))];
      void patchSettings({ security: { administrators: cleaned } }, okText);
    };
    const labelOfAdmin = (id: string) => knownUsers.find((u) => u.openId === id)?.label;

    return h(
      'div',
      { className: 'dfy-card' },
      h(
        'div',
        { className: 'dfy-card-head' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '管理员权限与跨会话边界'),
          h('p', { className: 'dfy-card-desc' }, '仅名单内的管理员 OpenID 可在 QQ 对话里解锁宿主工具与自然语言修改插件配置'),
        ),
        h('span', { className: 'dfy-badge dfy-badge-brand' }, `管理员 ${admins.length} 人`),
      ),
      h(
        'div',
        { className: 'dfy-grid-2' },
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '从已认识 QQ 好友中选择'),
          h(
            'div',
            { className: 'dfy-row' },
            h(
              'select',
              {
                className: 'dfy-select',
                style: { flex: 1 },
                value: selectedAdminFriend,
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) => setSelectedAdminFriend(e.target.value),
              },
              h('option', { value: '' }, availableUsers.length ? '选择好友添加为管理员...' : '暂无未添加的已知好友'),
              availableUsers.map((u) => h('option', { key: u.openId, value: u.openId }, u.label)),
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-primary',
                disabled: busy || !selectedAdminFriend,
                onClick: () => {
                  if (!selectedAdminFriend) return;
                  saveAdmins([...admins, selectedAdminFriend], '已添加好友为管理员');
                  setSelectedAdminFriend('');
                },
              },
              '添加选中好友',
            ),
          ),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '手动输入 QQ OpenID 添加'),
          h(
            'div',
            { className: 'dfy-row' },
            h('input', {
              type: 'text',
              className: 'dfy-input',
              style: { flex: 1 },
              placeholder: '输入用户的 QQ user_openid',
              value: manualAdminOpenId,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => setManualAdminOpenId(e.target.value),
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'dfy-btn dfy-btn-secondary',
                disabled: busy || !manualAdminOpenId.trim(),
                onClick: () => {
                  const id = manualAdminOpenId.trim();
                  if (!id) return;
                  saveAdmins([...admins, id], '已添加管理员 OpenID');
                  setManualAdminOpenId('');
                },
              },
              '添加 OpenID',
            ),
          ),
        ),
      ),
      admins.length === 0
        ? h('div', { className: 'dfy-hint' }, '当前尚未配置管理员（可在上方下拉选择已私聊/群聊过的好友，或手动输入 OpenID）。')
        : h(
            'div',
            { className: 'dfy-list' },
            admins.map((id) => {
              const label = labelOfAdmin(id);
              return h(
                'div',
                { key: id, className: 'dfy-list-item' },
                h(
                  'div',
                  { style: { minWidth: 0, flex: 1 } },
                  label ? h('div', { style: { fontWeight: 500 } }, label) : null,
                  h('div', { className: 'dfy-hint', style: { fontFamily: 'monospace', wordBreak: 'break-all' } }, id),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                    disabled: busy,
                    onClick: () => saveAdmins(admins.filter((x) => x !== id), '已移除管理员'),
                  },
                  '移除',
                ),
              );
            }),
          ),
      h(
        'div',
        { className: 'dfy-field' },
        h('label', { className: 'dfy-label' }, '新建与恢复对话的默认权限模式'),
        h(
          'select',
          {
            className: 'dfy-select',
            value: data.settings.security.defaultPermissionMode ?? 'danger-full-access',
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
              void patchSettings(
                { security: { defaultPermissionMode: e.target.value as 'danger-full-access' | 'workspace-write' | 'read-only' } },
                '默认对话权限模式已更新（新建或下次进入对话生效）',
              ),
          },
          h('option', { value: 'danger-full-access' }, '完全权限（推荐，解除工作区只读限制）'),
          h('option', { value: 'workspace-write' }, '工作区内修改'),
          h('option', { value: 'read-only' }, '仅可查看'),
        ),
        h('div', { className: 'dfy-hint' }, '控制所有 QQ 私聊、群聊对话创建/恢复时默认使用的 DSH 会话权限预设'),
      ),
      h(SwitchControl, {
        title: '允许在对话中跨 QQ 会话读取记录',
        description: '开启后可通过 qq_read_chat 回忆其他群聊或私聊的上下文',
        checked: data.settings.conversations.allowCrossRead,
        onChange: (checked) => void patchSettings({ conversations: { allowCrossRead: checked } }),
      }),
      h(SwitchControl, {
        title: '允许在对话中向其他 QQ 会话发消息',
        description: '开启后被拜托“帮我跟某人/某群说一声”时可直接跨会话传递',
        checked: data.settings.conversations.allowCrossSend,
        onChange: (checked) => void patchSettings({ conversations: { allowCrossSend: checked } }),
      }),
    );
  };

  const renderBackupTab = () => {
    const anyClearSelected =
      clearOpts.conversations || clearOpts.knowledge || clearOpts.people || clearOpts.mediaCache;

    return h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          { className: 'dfy-card-head' },
          h(
            'div',
            null,
            h('h3', { className: 'dfy-card-title' }, '清除对话与知识库数据（保留全部配置）'),
            h(
              'p',
              { className: 'dfy-card-desc' },
              '仅清理历史聊天记录、记忆知识库与临时缓存；QQ 绑定、模型/语音/轮转/自主生活配置、人设形象、表情包、管理员与 API 密钥均完整保留',
            ),
          ),
          h('span', { className: 'dfy-badge dfy-badge-warn' }, '保留配置'),
        ),
        h(SwitchControl, {
          title: '对话会话与聊天历史',
          description: '重置所有 QQ 群聊/私聊及自主生活会话上下文，清空活跃会话与执行记录',
          checked: clearOpts.conversations,
          onChange: (checked) => {
            setConfirmClear(false);
            setClearOpts({ ...clearOpts, conversations: checked });
          },
        }),
        h(SwitchControl, {
          title: '知识库与长期记忆',
          description: '清除已提炼的长期记忆、对话情节流、待整理缓冲与翻篇交接备忘',
          checked: clearOpts.knowledge,
          onChange: (checked) => {
            setConfirmClear(false);
            setClearOpts({ ...clearOpts, knowledge: checked });
          },
        }),
        h(SwitchControl, {
          title: '人物档案与群成员',
          description: '清除所有认识的朋友印象档案、多端 OpenID 关联及群内发言成员列表',
          checked: clearOpts.people,
          onChange: (checked) => {
            setConfirmClear(false);
            setClearOpts({ ...clearOpts, people: checked });
          },
        }),
        h(SwitchControl, {
          title: 'QQ 聊天附件缓存',
          description: '清理收发图片/语音/文件下载缓存（不影响统一形象照与收藏表情包库）',
          checked: clearOpts.mediaCache,
          onChange: (checked) => {
            setConfirmClear(false);
            setClearOpts({ ...clearOpts, mediaCache: checked });
          },
        }),
        confirmClear
          ? h(
              'div',
              { className: 'dfy-toast dfy-toast-err' },
              h('span', null, '确认立即清除所选数据？清除后无法恢复（所有设置、人设与密钥将完整保留）。'),
              h(
                'div',
                { className: 'dfy-row', style: { flexShrink: 0 } },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dfy-btn dfy-btn-danger dfy-btn-sm',
                    disabled: busy || !anyClearSelected,
                    onClick: async () => {
                      setBusy(true);
                      try {
                        const res = await apiJson<{
                          cleared: {
                            sessions: number;
                            conversations: number;
                            memories: number;
                            episodes: number;
                            handovers: number;
                            people: number;
                            mediaFiles: number;
                          };
                        }>('data/clear', {
                          method: 'POST',
                          body: clearOpts,
                        });
                        setConfirmClear(false);
                        await Promise.all([refreshState(), refreshMemoryData('')]);
                        const c = res.cleared;
                        flash(
                          `已清除数据并保留全部配置：会话 ${c.conversations}（${c.sessions} 个上下文）、记忆 ${c.memories}、情节 ${c.episodes}、交接 ${c.handovers}、人物 ${c.people}、附件缓存 ${c.mediaFiles}`,
                        );
                      } catch (e) {
                        setError(e instanceof Error ? e.message : '清除数据失败');
                      } finally {
                        setBusy(false);
                      }
                    },
                  },
                  '确认立即清除',
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dfy-btn dfy-btn-secondary dfy-btn-sm',
                    disabled: busy,
                    onClick: () => setConfirmClear(false),
                  },
                  '取消',
                ),
              ),
            )
          : h(
              'div',
              { className: 'dfy-row' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dfy-btn dfy-btn-danger',
                  disabled: busy || !anyClearSelected,
                  onClick: () => setConfirmClear(true),
                },
                '清除所选数据',
              ),
            ),
      ),
      h(
        'div',
        { className: 'dfy-card' },
        h(
          'div',
          null,
          h('h3', { className: 'dfy-card-title' }, '全量加密备份与恢复 (.zeta2)'),
          h('p', { className: 'dfy-card-desc' }, '采用 AES-256-GCM 加密并导出人设、形象照、共享表情库、SQLite 统一记忆与相关会话'),
        ),
        h(
          'div',
          { className: 'dfy-field' },
          h('label', { className: 'dfy-label' }, '备份加密 / 解密密码'),
          h('input', {
            type: 'password',
            className: 'dfy-input',
            placeholder: '请输入不少于 4 位的密码（导出与恢复均需填写）',
            value: backupPass,
            onChange: (e: React.ChangeEvent<HTMLInputElement>) => setBackupPass(e.target.value),
          }),
        ),
        h(
          'div',
          { className: 'dfy-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'dfy-btn dfy-btn-primary',
              onClick: async () => {
                try {
                  const res = await apiJson<{ fileName: string; dataBase64: string; entryCount: number }>('backup/export', {
                    method: 'POST',
                    body: { passphrase: backupPass },
                  });
                  downloadBase64File(res.fileName, res.dataBase64);
                  flash(`已导出加密备份（共 ${res.entryCount} 项，含一致 SQLite 记忆快照）`);
                } catch (e) {
                  setError(e instanceof Error ? e.message : '导出失败');
                }
              },
            },
            '导出加密备份 (.zeta2)',
          ),
          h(
            'label',
            { className: 'dfy-btn dfy-btn-secondary dfy-file-label' },
            '选择 .zeta2 档案校验并恢复',
            h('input', {
              type: 'file',
              accept: '.zeta2',
              onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const dataBase64 = await fileToBase64(file);
                  const info = await apiJson<{ entryCount: number }>('backup/inspect', {
                    method: 'POST',
                    body: { dataBase64, passphrase: backupPass },
                  });
                  setBackupInfo(`档案校验通过，包含 ${info.entryCount} 项内容`);
                  const restored = await apiJson<{ requiresRestart: boolean }>('backup/restore', {
                    method: 'POST',
                    body: { dataBase64, passphrase: backupPass },
                  });
                  flash(restored.requiresRestart ? '恢复完成！请重启 DeepSeek Harness 以加载恢复的数据。' : '恢复完成！');
                } catch (err) {
                  setError(err instanceof Error ? err.message : '备份校验或恢复失败');
                }
              },
            }),
          ),
        ),
        backupInfo ? h('div', { className: 'dfy-hint' }, backupInfo) : null,
      ),
    );
  };

  return h(
    'div',
    { className: 'dfy-root' },
    h(
      'div',
      { className: 'dfy-hero' },
      h(
        'div',
        { className: 'dfy-hero-main' },
        h(
          'div',
          { className: 'dfy-avatar' },
          photoDataUrl ? h('img', { src: photoDataUrl, alt: data.identity.name }) : h(BigFishEmblem, { size: 26 }),
        ),
        h(
          'div',
          { style: { minWidth: 0 } },
          h(
            'h2',
            { className: 'dfy-hero-title' },
            h('span', null, data.identity.name),
            h('span', { className: 'dfy-badge dfy-badge-brand' }, `大肥鱼 · r${data.identity.revision}`),
          ),
          h('p', { className: 'dfy-hero-sub' }, data.identity.mood || '正在保持活跃，随时可以聊天'),
        ),
      ),
      h(
        'div',
        { className: 'dfy-hero-badges' },
        h(
          'span',
          {
            className:
              data.qqConnection?.status === 'connected'
                ? 'dfy-badge dfy-badge-ok'
                : data.qqConnection?.status === 'connecting'
                  ? 'dfy-badge dfy-badge-brand'
                  : 'dfy-badge dfy-badge-warn',
          },
          data.qqConnection?.status === 'connected'
            ? 'QQ：已连接'
            : data.qqConnection?.status === 'connecting'
              ? 'QQ：连接中'
              : data.qqConnection?.status === 'error' || data.qqConnection?.status === 'disconnected'
                ? 'QQ：连接异常'
                : 'QQ：未连接',
        ),
        h('span', { className: 'dfy-badge' }, `人物 ${peopleCount}`),
        h('span', { className: 'dfy-badge' }, `记忆 ${memoryCount}`),
        h(
          'span',
          { className: data.life.running ? 'dfy-badge dfy-badge-brand' : data.life.enabled ? 'dfy-badge dfy-badge-ok' : 'dfy-badge' },
          `自主生活：${data.life.running ? '活动中' : data.life.enabled ? '已启用' : '未启用'}`,
        ),
      ),
    ),
    h(
      'div',
      { className: 'dfy-tabs', role: 'tablist' },
      TABS.map((item) =>
        h(
          'button',
          {
            key: item.id,
            type: 'button',
            role: 'tab',
            'aria-selected': tab === item.id,
            'data-active': tab === item.id ? 'true' : 'false',
            className: 'dfy-tab',
            onClick: () => setTab(item.id),
          },
          item.label,
        ),
      ),
    ),
    notice
      ? h(
          'div',
          { className: 'dfy-toast dfy-toast-ok' },
          h('span', null, notice),
          h('button', { type: 'button', className: 'dfy-btn dfy-btn-sm', onClick: () => setNotice('') }, '×'),
        )
      : null,
    error
      ? h(
          'div',
          { className: 'dfy-toast dfy-toast-err' },
          h('span', null, error),
          h('button', { type: 'button', className: 'dfy-btn dfy-btn-sm', onClick: () => setError('') }, '×'),
        )
      : null,
    tab === 'identity'
      ? renderIdentityTab()
      : tab === 'memory'
        ? renderMemoryTab()
        : tab === 'life'
          ? renderLifeTab()
          : tab === 'memes'
            ? renderMemesTab()
            : tab === 'speech'
              ? renderSpeechTab()
              : tab === 'creative'
                ? renderCreativeTab()
                : tab === 'qq'
                  ? renderQqTab()
                  : tab === 'security'
                    ? renderSecurityTab()
                    : renderBackupTab(),
  );
}

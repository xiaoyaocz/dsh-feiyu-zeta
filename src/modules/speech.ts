import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CompanionRuntime } from '../core/runtime.ts';
import { registerJsonTool } from '../shared/tool-output.ts';
import type { SpeechSettings } from '../types.ts';

const MIMO_CHAT_COMPLETIONS_URL = 'https://api.xiaomimimo.com/v1/chat/completions';
const MINIMAX_T2A_URL = 'https://api.minimax.cn/v1/t2a_v2';

export interface VoiceOption {
  id: string;
  name: string;
  provider: 'mimo' | 'minimax';
  group: string;
  note?: string;
}

export const MIMO_TTS_MODELS = ['mimo-v2.5-tts', 'mimo-v2-tts'] as const;
export const MINIMAX_TTS_MODELS = [
  'speech-2.8-hd',
  'speech-2.8-turbo',
  'speech-2.6-hd',
  'speech-2.6-turbo',
  'speech-02-hd',
  'speech-02-turbo',
] as const;

export const BUILTIN_VOICE_OPTIONS: VoiceOption[] = [
  // MiMo-V2.5-TTS 官方预置音色
  { id: 'mimo_default', name: 'MiMo 默认（中国集群默认冰糖，其余 Mia）', provider: 'mimo', group: 'MiMo 默认' },
  { id: '冰糖', name: '冰糖（中文 · 女声）', provider: 'mimo', group: 'MiMo 中文' },
  { id: '茉莉', name: '茉莉（中文 · 女声）', provider: 'mimo', group: 'MiMo 中文' },
  { id: '苏打', name: '苏打（中文 · 男声）', provider: 'mimo', group: 'MiMo 中文' },
  { id: '白桦', name: '白桦（中文 · 男声）', provider: 'mimo', group: 'MiMo 中文' },
  { id: 'Mia', name: 'Mia（英文 · 女声）', provider: 'mimo', group: 'MiMo 英文' },
  { id: 'Chloe', name: 'Chloe（英文 · 女声）', provider: 'mimo', group: 'MiMo 英文' },
  { id: 'Milo', name: 'Milo（英文 · 男声）', provider: 'mimo', group: 'MiMo 英文' },
  { id: 'Dean', name: 'Dean（英文 · 男声）', provider: 'mimo', group: 'MiMo 英文' },

  // MiniMax 官方系统音色 — 中文（普通话）
  { id: 'male-qn-qingse', name: '青涩青年音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-jingying', name: '精英青年音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-badao', name: '霸道青年音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-daxuesheng', name: '青年大学生音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-shaonv', name: '少女音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-yujie', name: '御姐音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-chengshu', name: '成熟女性音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-tianmei', name: '甜美女性音色', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-qingse-jingpin', name: '青涩青年音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-jingying-jingpin', name: '精英青年音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-badao-jingpin', name: '霸道青年音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'male-qn-daxuesheng-jingpin', name: '青年大学生音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-shaonv-jingpin', name: '少女音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-yujie-jingpin', name: '御姐音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-chengshu-jingpin', name: '成熟女性音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'female-tianmei-jingpin', name: '甜美女性音色-beta', provider: 'minimax', group: '中文（普通话）' },
  { id: 'clever_boy', name: '聪明男童', provider: 'minimax', group: '中文（普通话）' },
  { id: 'cute_boy', name: '可爱男童', provider: 'minimax', group: '中文（普通话）' },
  { id: 'lovely_girl', name: '萌萌女童', provider: 'minimax', group: '中文（普通话）' },
  { id: 'cartoon_pig', name: '卡通猪小琪', provider: 'minimax', group: '中文（普通话）' },
  { id: 'bingjiao_didi', name: '病娇弟弟', provider: 'minimax', group: '中文（普通话）' },
  { id: 'junlang_nanyou', name: '俊朗男友', provider: 'minimax', group: '中文（普通话）' },
  { id: 'chunzhen_xuedi', name: '纯真学弟', provider: 'minimax', group: '中文（普通话）' },
  { id: 'lengdan_xiongzhang', name: '冷淡学长', provider: 'minimax', group: '中文（普通话）' },
  { id: 'badao_shaoye', name: '霸道少爷', provider: 'minimax', group: '中文（普通话）' },
  { id: 'tianxin_xiaoling', name: '甜心小玲', provider: 'minimax', group: '中文（普通话）' },
  { id: 'qiaopi_mengmei', name: '俏皮萌妹', provider: 'minimax', group: '中文（普通话）' },
  { id: 'wumei_yujie', name: '妩媚御姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'diadia_xuemei', name: '嗲嗲学妹', provider: 'minimax', group: '中文（普通话）' },
  { id: 'danya_xuejie', name: '淡雅学姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Reliable_Executive', name: '沉稳高管', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_News_Anchor', name: '新闻女声', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Mature_Woman', name: '傲娇御姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Unrestrained_Young_Man', name: '不羁青年', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Arrogant_Miss', name: '嚣张小姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Robot_Armor', name: '机械战甲', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Kind-hearted_Antie', name: '热心大婶', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_HK_Flight_Attendant', name: '港普空姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Humorous_Elder', name: '搞笑大爷', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Gentleman', name: '温润男声', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Warm_Bestie', name: '温暖闺蜜', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Male_Announcer', name: '播报男声', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Sweet_Lady', name: '甜美女声', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Southern_Young_Man', name: '南方小哥', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Wise_Women', name: '阅历姐姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Gentle_Youth', name: '温润青年', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Warm_Girl', name: '温暖少女', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Kind-hearted_Elder', name: '花甲奶奶', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Cute_Spirit', name: '憨憨萌兽', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Radio_Host', name: '电台男主播', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Lyrical_Voice', name: '抒情男声', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Straightforward_Boy', name: '率真弟弟', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Sincere_Adult', name: '真诚青年', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Gentle_Senior', name: '温柔学姐', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Stubborn_Friend', name: '嘴硬竹马', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Crisp_Girl', name: '清脆少女', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Pure-hearted_Boy', name: '清澈邻家弟弟', provider: 'minimax', group: '中文（普通话）' },
  { id: 'Chinese (Mandarin)_Soft_Girl', name: '柔和少女', provider: 'minimax', group: '中文（普通话）' },

  // MiniMax 官方系统音色 — 中文（粤语）
  { id: 'Cantonese_ProfessionalHost（F)', name: '专业女主持（粤语）', provider: 'minimax', group: '中文（粤语）' },
  { id: 'Cantonese_GentleLady', name: '温柔女声（粤语）', provider: 'minimax', group: '中文（粤语）' },
  { id: 'Cantonese_ProfessionalHost（M)', name: '专业男主持（粤语）', provider: 'minimax', group: '中文（粤语）' },
  { id: 'Cantonese_PlayfulMan', name: '活泼男声（粤语）', provider: 'minimax', group: '中文（粤语）' },
  { id: 'Cantonese_CuteGirl', name: '可爱女孩（粤语）', provider: 'minimax', group: '中文（粤语）' },
  { id: 'Cantonese_KindWoman', name: '善良女声（粤语）', provider: 'minimax', group: '中文（粤语）' },

  // MiniMax 官方系统音色 — 英文
  { id: 'Santa_Claus', name: 'Santa Claus', provider: 'minimax', group: '英文' },
  { id: 'Grinch', name: 'Grinch', provider: 'minimax', group: '英文' },
  { id: 'Rudolph', name: 'Rudolph', provider: 'minimax', group: '英文' },
  { id: 'Arnold', name: 'Arnold', provider: 'minimax', group: '英文' },
  { id: 'Charming_Santa', name: 'Charming Santa', provider: 'minimax', group: '英文' },
  { id: 'Charming_Lady', name: 'Charming Lady', provider: 'minimax', group: '英文' },
  { id: 'Sweet_Girl', name: 'Sweet Girl', provider: 'minimax', group: '英文' },
  { id: 'Cute_Elf', name: 'Cute Elf', provider: 'minimax', group: '英文' },
  { id: 'Attractive_Girl', name: 'Attractive Girl', provider: 'minimax', group: '英文' },
  { id: 'Serene_Woman', name: 'Serene Woman', provider: 'minimax', group: '英文' },
  { id: 'English_Trustworthy_Man', name: 'Trustworthy Man', provider: 'minimax', group: '英文' },
  { id: 'English_Graceful_Lady', name: 'Graceful Lady', provider: 'minimax', group: '英文' },
  { id: 'English_Aussie_Bloke', name: 'Aussie Bloke', provider: 'minimax', group: '英文' },
  { id: 'English_Whispering_girl', name: 'Whispering girl', provider: 'minimax', group: '英文' },
  { id: 'English_Diligent_Man', name: 'Diligent Man', provider: 'minimax', group: '英文' },
  { id: 'English_Gentle-voiced_man', name: 'Gentle-voiced man', provider: 'minimax', group: '英文' },

  // MiniMax 官方系统音色 — 日文
  { id: 'Japanese_IntellectualSenior', name: 'Intellectual Senior', provider: 'minimax', group: '日文' },
  { id: 'Japanese_DecisivePrincess', name: 'Decisive Princess', provider: 'minimax', group: '日文' },
  { id: 'Japanese_LoyalKnight', name: 'Loyal Knight', provider: 'minimax', group: '日文' },
  { id: 'Japanese_DominantMan', name: 'Dominant Man', provider: 'minimax', group: '日文' },
  { id: 'Japanese_SeriousCommander', name: 'Serious Commander', provider: 'minimax', group: '日文' },
  { id: 'Japanese_ColdQueen', name: 'Cold Queen', provider: 'minimax', group: '日文' },
  { id: 'Japanese_DependableWoman', name: 'Dependable Woman', provider: 'minimax', group: '日文' },
  { id: 'Japanese_GentleButler', name: 'Gentle Butler', provider: 'minimax', group: '日文' },
  { id: 'Japanese_KindLady', name: 'Kind Lady', provider: 'minimax', group: '日文' },
  { id: 'Japanese_CalmLady', name: 'Calm Lady', provider: 'minimax', group: '日文' },
  { id: 'Japanese_OptimisticYouth', name: 'Optimistic Youth', provider: 'minimax', group: '日文' },
  { id: 'Japanese_GenerousIzakayaOwner', name: 'Generous Izakaya Owner', provider: 'minimax', group: '日文' },
  { id: 'Japanese_SportyStudent', name: 'Sporty Student', provider: 'minimax', group: '日文' },
  { id: 'Japanese_InnocentBoy', name: 'Innocent Boy', provider: 'minimax', group: '日文' },
  { id: 'Japanese_GracefulMaiden', name: 'Graceful Maiden', provider: 'minimax', group: '日文' },
];

export interface SynthesizeResult {
  filePath: string;
  provider: 'mimo' | 'minimax';
  voice: string;
  mime: string;
  byteLength: number;
}

function buildMimoTtsMessages(text: string, emotion?: string): Array<{ role: string; content: string }> {
  const stylePrompt = emotion?.trim()
    ? `请用「${emotion.trim()}」的语气和风格自然读出下面这句话。`
    : '请自然读出下面这句话。';
  return [
    { role: 'user', content: stylePrompt },
    { role: 'assistant', content: text },
  ];
}

export async function synthesizeMimoTts(options: {
  apiKey: string;
  model: string;
  voice: string;
  text: string;
  speed: number;
  emotion?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{ bytes: Uint8Array; ext: string; mime: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(Math.max(3000, options.timeoutMs));
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  const res = await fetchImpl(MIMO_CHAT_COMPLETIONS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model || 'mimo-v2.5-tts',
      messages: buildMimoTtsMessages(options.text, options.emotion),
      audio: {
        format: 'mp3',
        voice: options.voice || 'mimo_default',
      },
      stream: false,
    }),
    signal,
  });

  const payload = await res.json().catch(() => undefined) as {
    choices?: Array<{ message?: { audio?: { data?: string; format?: string } } }>;
    error?: { message?: string };
  } | undefined;
  if (!res.ok) {
    throw new Error(`MiMo TTS 失败: ${payload?.error?.message || `HTTP ${res.status}`}`);
  }
  const b64 = payload?.choices?.[0]?.message?.audio?.data;
  if (!b64) {
    throw new Error('MiMo TTS 未返回音频数据');
  }
  return {
    bytes: new Uint8Array(Buffer.from(b64, 'base64')),
    ext: '.mp3',
    mime: 'audio/mpeg',
  };
}

const MINIMAX_EMOTIONS = new Set([
  'happy',
  'sad',
  'angry',
  'fearful',
  'disgusted',
  'surprised',
  'calm',
  'fluent',
  'whisper',
  'neutral',
]);

export function normalizeMinimaxEmotion(raw?: string): string | undefined {
  const clean = raw?.trim();
  if (!clean) return undefined;
  const lower = clean.toLowerCase();
  if (MINIMAX_EMOTIONS.has(lower)) return lower;
  if (/开心|高兴|愉快|快乐|兴奋|活泼|元气|轻快|俏皮|欢快|明快|笑/.test(clean)) return 'happy';
  if (/难过|伤心|委屈|失落|低落|忧伤|哭/.test(clean)) return 'sad';
  if (/生气|愤怒|恼火|气愤|不满/.test(clean)) return 'angry';
  if (/害怕|恐惧|紧张|惊恐|慌/.test(clean)) return 'fearful';
  if (/厌恶|嫌弃|反感/.test(clean)) return 'disgusted';
  if (/惊讶|震惊|惊喜|吃惊/.test(clean)) return 'surprised';
  if (/小声|轻声|耳语|悄悄|低语/.test(clean)) return 'whisper';
  if (/温柔|平静|安静|舒缓|放松|自然|沉稳|平和|温和/.test(clean)) return 'calm';
  if (/流畅|播报|电台|清晰/.test(clean)) return 'fluent';
  return undefined;
}

export async function synthesizeMinimaxTts(options: {
  apiKey: string;
  model: string;
  voice: string;
  text: string;
  speed: number;
  emotion?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<{ bytes: Uint8Array; ext: string; mime: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutSignal = AbortSignal.timeout(Math.max(3000, options.timeoutMs));
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
  const normalizedEmotion = normalizeMinimaxEmotion(options.emotion);

  const run = async (emotion?: string) => {
    const res = await fetchImpl(MINIMAX_T2A_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: options.model || 'speech-2.8-hd',
        text: options.text,
        stream: false,
        voice_setting: {
          voice_id: options.voice || 'female-shaonv',
          speed: Math.min(2, Math.max(0.5, options.speed || 1)),
          vol: 1,
          pitch: 0,
          ...(emotion ? { emotion } : {}),
        },
        audio_setting: {
          sample_rate: 32000,
          bitrate: 128000,
          format: 'mp3',
          channel: 1,
        },
      }),
      signal,
    });

    const payload = await res.json().catch(() => undefined) as {
      data?: { audio?: string };
      base_resp?: { status_code?: number; status_msg?: string };
    } | undefined;
    return { res, payload };
  };

  let { res, payload } = await run(normalizedEmotion);
  if (
    normalizedEmotion &&
    (!res.ok || (payload?.base_resp?.status_code && payload.base_resp.status_code !== 0)) &&
    (payload?.base_resp?.status_code === 2013 || /emotion|invalid\s*param/i.test(payload?.base_resp?.status_msg || ''))
  ) {
    ({ res, payload } = await run(undefined));
  }
  if (!res.ok || (payload?.base_resp?.status_code && payload.base_resp.status_code !== 0)) {
    throw new Error(`MiniMax TTS 失败: ${payload?.base_resp?.status_msg || `HTTP ${res.status}`}`);
  }
  const hex = payload?.data?.audio;
  if (!hex) {
    throw new Error('MiniMax TTS 未返回音频数据');
  }
  return {
    bytes: new Uint8Array(Buffer.from(hex, 'hex')),
    ext: '.mp3',
    mime: 'audio/mpeg',
  };
}

export async function synthesizeSpeechToFile(options: {
  speech: SpeechSettings;
  apiKey: string;
  text: string;
  outputDir: string;
  provider?: 'mimo' | 'minimax';
  model?: string;
  voice?: string;
  emotion?: string;
  speed?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<SynthesizeResult> {
  const provider = options.provider ?? options.speech.provider;
  const trimmed = options.text.trim();
  if (!trimmed) throw new Error('语音文本不能为空');
  if (trimmed.length > options.speech.maxTextCharacters) {
    throw new Error(`语音文本长度超过上限 (${options.speech.maxTextCharacters} 字)`);
  }

  const cfg = provider === 'minimax' ? options.speech.minimax : options.speech.mimo;
  const model = options.model?.trim() || cfg.model;
  const voice = options.voice?.trim() || cfg.voice;
  const speed = options.speed ?? cfg.speed;
  const emotion = options.emotion ?? cfg.emotion;

  const out = provider === 'minimax'
    ? await synthesizeMinimaxTts({
        apiKey: options.apiKey,
        model,
        voice,
        text: trimmed,
        speed,
        emotion,
        timeoutMs: options.speech.timeoutMs,
        signal: options.signal,
        fetchImpl: options.fetchImpl,
      })
    : await synthesizeMimoTts({
        apiKey: options.apiKey,
        model,
        voice,
        text: trimmed,
        speed,
        emotion,
        timeoutMs: options.speech.timeoutMs,
        signal: options.signal,
        fetchImpl: options.fetchImpl,
      });

  await mkdir(options.outputDir, { recursive: true });
  const filePath = join(options.outputDir, `tts-${provider}-${Date.now()}${out.ext}`);
  await writeFile(filePath, out.bytes);
  return {
    filePath,
    provider,
    voice,
    mime: out.mime,
    byteLength: out.bytes.byteLength,
  };
}

export function registerSpeechTools(runtime: CompanionRuntime): void {
  registerJsonTool(runtime.ctx, {
    name: 'voice_list',
    description: '查看当前语音配置与可用预设声线。',
    parameters: { type: 'object', properties: {} },
    execute: () => {
      const s = runtime.state.speech;
      return {
        enabled: s.enabled,
        activeProvider: s.provider,
        activeVoice: s.provider === 'minimax' ? s.minimax.voice : s.mimo.voice,
        voices: BUILTIN_VOICE_OPTIONS,
      };
    },
  });

  registerJsonTool(runtime.ctx, {
    name: 'voice_speak',
    description: '把一句话合成语音消息（默认按当前设定声线生成；send=true 时直接发到 QQ）。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '要读出来的口语内容' },
        send: { type: 'boolean', description: '是否立即发出到当前/指定聊天，默认 true' },
        target: { type: 'string', description: '可选：目标会话 (c2c:<id> 或 group:<id>)' },
        emotion: { type: 'string', description: '可选：语气提示（如开心、温柔、小声；MiniMax 会自动映射并在不支持时回退）' },
        voice: { type: 'string', description: '可选：覆盖预设音色 id' },
      },
      required: ['text'],
    },
    execute: async (
      args: { text: string; send?: boolean; target?: string; emotion?: string; voice?: string },
      exec: { agent: unknown; signal: AbortSignal },
    ) => {
      const speech = runtime.state.speech;
      if (!speech.enabled) throw new Error('语音合成功能当前已关闭');
      const shouldSend = args.send !== false;
      if (shouldSend) runtime.validateSendTarget(exec.agent, args.target, 'speech');

      const provider = speech.provider;
      const apiKey = await runtime.resolveApiKey(provider);
      const dir = await runtime.directoryFor(exec.agent, 'speech');
      const synth = await synthesizeSpeechToFile({
        speech,
        apiKey,
        text: args.text,
        outputDir: dir,
        provider,
        voice: args.voice,
        emotion: args.emotion,
        signal: exec.signal,
      });

      if (!shouldSend) return { ok: true, ...synth, sent: false };
      const sent = await runtime.sendFile(exec.agent, synth.filePath, args.target, exec.signal, {
        mediaKind: 'speech',
        summary: `[发送了语音消息：「${args.text.trim().slice(0, 300)}」]`,
      });
      return { ok: true, ...synth, sent: true, delivery: sent };
    },
  });

  registerJsonTool(runtime.ctx, {
    name: 'voice_send',
    description: '把已生成的本地语音文件发往当前或指定 QQ 会话。',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: '本地音频文件路径' },
        target: { type: 'string', description: '可选：目标会话 (c2c:<id> 或 group:<id>)' },
      },
      required: ['path'],
    },
    execute: async (args: { path: string; target?: string }, exec: { agent: unknown; signal: AbortSignal }) => {
      return runtime.sendFile(exec.agent, args.path, args.target, exec.signal);
    },
  });
}

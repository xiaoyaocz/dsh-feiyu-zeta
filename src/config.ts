import Schema from '@deepseek-ai/schemastery';

export interface AccessControlConfig {
  c2cMode: 'open' | 'allowlist' | 'disabled';
  c2cAllow: string[];
  groupMode: 'open' | 'allowlist' | 'disabled';
  groupAllow: string[];
}

export interface MediaConfig {
  enabled: boolean;
  maxMB: number;
  ttlHours: number;
}

export interface VisionConfig {
  enabled: boolean;
  provider: string;
  model: string;
  defaultPrompt: string;
  maxBytes: number;
  maxTokens: number;
  timeoutMs: number;
}

export interface SendFileConfig {
  restrictPaths: boolean;
  extraRoots: string[];
  sendPresentedFiles: boolean;
  maxFiles: number;
}

export interface ImQQBotConfig {
  zeta?: { dataDir?: string; connectQQ?: boolean };
  appId: string;
  appSecret: string;
  provider?: string;
  model?: string;
  reasoningEffort?: string;
  preset?: string;
  cwd?: string;
  requireMention: boolean;
  multiBubble: boolean;
  streaming: boolean;
  groupPrompt?: string;
  directPrompt?: string;
  textChunkLimit: number;
  sessionIdleTimeout: number;
  maxQueue: number;
  processingTimeoutMs: number;
  askTimeoutMs: number;
  historyLimit: number;
  access: AccessControlConfig;
  showToolResults: boolean;
  debug: boolean;
  media: MediaConfig;
  vision: VisionConfig;
  sendFile: SendFileConfig;
}

export const AccessControlSchema: Schema<AccessControlConfig> = Schema.object({
  c2cMode: Schema.union(['open', 'allowlist', 'disabled']).default('open').description('私聊访问模式'),
  c2cAllow: Schema.array(Schema.string()).default([]).description('私聊白名单'),
  groupMode: Schema.union(['open', 'allowlist', 'disabled']).default('open').description('群聊访问模式'),
  groupAllow: Schema.array(Schema.string()).default([]).description('群聊白名单'),
});

export const ConfigSchema: Schema<ImQQBotConfig> = Schema.object({
  zeta: Schema.object({
    dataDir: Schema.string().description('陪伴数据目录，留空使用 $DSH_HOME/zeta'),
    connectQQ: Schema.boolean().default(true).description('启动 QQ 网关；离线测试可关闭'),
  }).default({ connectQQ: true }),
  appId: Schema.string().default('').description('QQ 机器人 AppID'),
  appSecret: Schema.string().default('').role('secret').description('QQ 机器人 AppSecret'),
  provider: Schema.string().description('LLM provider'),
  model: Schema.string().description('Model id'),
  reasoningEffort: Schema.string().default('').description('主对话模型思考等级（留空跟随模型默认）'),
  preset: Schema.string().description('Agent preset id'),
  cwd: Schema.string().description('默认工作目录'),
  requireMention: Schema.boolean().default(false).description('群聊是否只处理 @bot 消息；关闭后可自然旁听并按需回复'),
  multiBubble: Schema.boolean().default(true).description('按 ||| 分隔自然连发多条短消息'),
  streaming: Schema.boolean().default(false).description('私聊是否开启流式输出（开启后不拆多条气泡）'),
  groupPrompt: Schema.string().description('群聊补充风格说明'),
  directPrompt: Schema.string().description('私聊补充风格说明'),
  textChunkLimit: Schema.number().default(4500).description('单条消息最大字符数'),
  sessionIdleTimeout: Schema.number().default(30 * 60 * 1000).description('会话闲置回收超时(ms)'),
  maxQueue: Schema.number().default(20).description('并发队列最大长度'),
  processingTimeoutMs: Schema.number().default(30 * 60 * 1000).description('单批处理超时(ms)'),
  askTimeoutMs: Schema.number().default(5 * 60 * 1000).description('问答按钮超时(ms)'),
  historyLimit: Schema.number().default(12).description('群聊本地历史缓冲条数'),
  access: AccessControlSchema.default({
    c2cMode: 'open',
    c2cAllow: [],
    groupMode: 'open',
    groupAllow: [],
  }).description('访问控制'),
  showToolResults: Schema.boolean().default(false).description('是否向 QQ 直接展示工具原始结果'),
  debug: Schema.boolean().default(false).description('调试日志'),
  media: Schema.object({
    enabled: Schema.boolean().default(true).description('是否下载并理解 QQ 附件'),
    maxMB: Schema.number().min(1).max(30).default(30).description('附件大小上限(MiB)'),
    ttlHours: Schema.number().default(24).description('QQ 附件缓存保留时长(小时)，0=永久'),
  }).default({
    enabled: true,
    maxMB: 30,
    ttlHours: 24,
  }).description('多媒体附件配置'),
  vision: Schema.object({
    enabled: Schema.boolean().default(true).description('主模型纯文本时是否启用兜底视觉模型'),
    provider: Schema.string().default('').description('兜底视觉模型 provider'),
    model: Schema.string().default('').description('兜底视觉模型 id'),
    defaultPrompt: Schema.string().default('请用简洁自然的中文描述这张图片里看到了什么，保留关键文字、画面细节和情绪氛围。').description('默认识图提示词'),
    maxBytes: Schema.number().default(15 * 1024 * 1024).description('识图文件字节上限'),
    maxTokens: Schema.number().default(1024).description('识图输出 token 上限'),
    timeoutMs: Schema.number().default(120000).description('识图超时(ms)'),
  }).default({
    enabled: true,
    provider: '',
    model: '',
    defaultPrompt: '请用简洁自然的中文描述这张图片里看到了什么，保留关键文字、画面细节和情绪氛围。',
    maxBytes: 15 * 1024 * 1024,
    maxTokens: 1024,
    timeoutMs: 120000,
  }).description('视觉理解配置'),
  sendFile: Schema.object({
    restrictPaths: Schema.boolean().default(true).description('是否限制发文件根目录'),
    extraRoots: Schema.array(Schema.string()).default([]).description('额外允许发送文件的根目录'),
    sendPresentedFiles: Schema.boolean().default(true).description('是否把 present 交付物自动发到 QQ'),
    maxFiles: Schema.number().default(4).description('单轮最多投递交付文件数'),
  }).default({
    restrictPaths: true,
    extraRoots: [],
    sendPresentedFiles: true,
    maxFiles: 4,
  }).description('附件发送配置'),
});

# 大肥鱼 (dsh-feiyu-zeta 1.0)

面向 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) `0.2.x` 的 QQ 陪伴机器人与自主生活插件。

`1.0.0` 版本从零彻底重构，核心解决：**统一跨对话记忆、人物多端身份关联、原生多模态感知（图片/语音/Office文档/转发消息）以及彻底剥离默认编码 AI 味。**

---

## 核心特性

### 1. 真正纯净的人格提示词体系
- 通过 DSH `@deepseek-ai/dsh-system-prompt` 接管协议（`PERSONA_PREFIX_SECTION` + `complete: true` + `suppressRuntimeContext()`），彻底移除宿主默认编码身份与 IDE 工程化样板，只保留纯粹的陪伴人格与实时动态现场上下文。
- 群聊默认支持自然旁听（`requireMention: false`），配合 `chat_skip` 在无关刷屏时保持安静；多句回复支持用 `|||` 自然拆分为多条气泡发出。

### 2. 跨会话统一记忆引擎（SQLite WAL + FTS5 + 后台蒸馏）
- **实时情节流 + 后台轻量蒸馏**：每轮对话即时落盘（`<dataDir>/memory/companion.db`），防抖后由轻量总结模型后台提取长期记忆、人物印象与心情变化（`MemoryDistiller`），`/new` 或维护前自动冲刷不丢失。
- **中文分词检索**：内置 CJK 双字+单字切词索引，不依赖外部扩展。
- **人物与跨群/私聊身份关联**：自动追踪发送者，支持在管理面板将同一好友在群聊和私聊里的不同 OpenID 合并（`linkPeople`），跨场景共享记忆同时严守私聊隐私边界（`person:<id>` / `group:<id>` / `shared` / `self`）。

### 3. 全链路原生多模态感知
- **看图**：优先通过 `ctx.attachments.saveImage` 注入原生 `ImageBlock`；模型不支持多模态时自动切换 `vision` 辅助识图模型或 `inspect_image` 工具。
- **下载增强**：支持 Clash/Sing-box Fake-IP (`198.18.0.0/15`)、HTTP/HTTPS 与 `gzip`/`br`/`deflate` 解压、文件魔数识别及并发防重名存储。
- **语音识别**：优先读取 QQ 内置 `asr_refer_text`，缺失时自动下载 `voice_wav_url` 并调用 MiMo ASR (`mimo-v2.5-asr`) 转写。
- **文档与转发**：自动保存 `FileBlock` 并提取纯文本/代码与 `.docx`/`.xlsx`/`.pptx`（XML 提取）内容预览，支持解析合并转发消息与引用消息。

### 4. 完整陪伴与创造工具集
- **表情包**：内置 24 张小鲸鱼日常表情（`vendor/dsh-meme`）+ 跨会话共享自学表情库（支持网页端单张上传与 ZIP 批量导入/导出）。
- **语音合成**：接入 MiMo TTS 与 MiniMax TTS（支持情绪/语速/试听预览）。
- **形象与生图**：统一形象设定图（`persona_photo_get`）+ ApiMart 生图保持角色外观一致性。
- **浏览与临时网页**：Cloudflare Browser Rendering 动态网页阅读/截图 + Cloudflare Workers 临时页面一键部署。
- **自主生活**：独立 DSH 会话与单次定时器唤醒（`life_update` / `life_plan_next`），空闲时自主思考、浏览、作画并主动归档经历到统一记忆库。
- **加密备份与恢复（v2）**：通过管理窗口一键导出含 `VACUUM INTO` 一致性 SQLite 记忆库与会话的 `.zeta2` AES-256-GCM 加密备份。

---

## 快速开始

### 环境要求
- DeepSeek Harness `>=0.2.1-rc.3 <0.3.0`（已在桌面端 `0.2.2-rc.3` 实测）
- Node.js `>=24.9.0`（内置 `node:sqlite`）

### 构建与校验

```bash
npm install
npm run check
npm test
npm run build
npm run check:distribution
```

在左侧导航栏或设置页找到 **「大肥鱼」**，即可扫码或手动填写 QQ Bot AppID / AppSecret，并在 9 个标签页中一站式管理人设、记忆与人物图谱、自主生活、表情、语音、生图/部署、安全权限与加密备份。

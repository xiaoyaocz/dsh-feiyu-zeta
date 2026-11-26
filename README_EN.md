# dsh-feiyu-zeta (1.0.0)

A full-rewrite QQ companion & autonomous life plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness) `0.2.x`.

Built cleanly for `1.0.0` with **unified cross-chat memory (SQLite FTS5 + background distillation)**, **multi-OpenID person linking**, **native multimodal QQ attachment handling**, and **pure companion prompt takeover** free of coding-agent boilerplate.

---

## Key Capabilities

- **Pure Companion System Prompt**: Uses DSH `@deepseek-ai/dsh-system-prompt` (`PERSONA_PREFIX_SECTION` + `complete: true` + `suppressRuntimeContext()`) to strip default engineering/IDE framing while keeping a `required: true` dynamic live context.
- **Natural QQ Interaction**: Supports unmentioned group listening (`requireMention: false`) with `chat_skip` silence control and `|||` multi-bubble pacing.
- **Hybrid Unified Memory (`node:sqlite` + FTS5)**: Records turns immediately across C2C, groups, and Autonomous Life; runs debounced lightweight LLM distillation (`MemoryDistiller`) into long-term facts, preferences, promises, and mood updates with CJK bigram search and privacy scopes (`shared`, `self`, `group:<id>`, `person:<id>`).
- **Reliable Multimodal Pipeline**:
  - Fake-IP (`198.18.0.0/15`) & compressed CDN safe downloader with magic-byte sniffing.
  - Native `ImageBlock` injection via `ctx.attachments.saveImage` with automatic `vision` model fallback.
  - Inbound voice ASR (QQ `asr_refer_text` -> `voice_wav_url` + MiMo `mimo-v2.5-asr`).
  - Document text & `.docx` / `.xlsx` / `.pptx` preview extraction + merged-forward parser.
- **Companion Modules**: Built-in & shared memes (`vendor/dsh-meme`), MiMo/MiniMax TTS, Persona Photo & ApiMart image generation, Cloudflare Browser Rendering & temporary Workers deploys, Autonomous Life scheduler, and AES-256-GCM encrypted backup/restore (`.zeta2` with `VACUUM INTO` SQLite snapshot).

## Development & Verification

```bash
npm install
npm run check
npm test
npm run build
npm run check:distribution
```

Requires DeepSeek Harness `>=0.2.1-rc.3 <0.3.0` and Node.js `>=24.9.0`.

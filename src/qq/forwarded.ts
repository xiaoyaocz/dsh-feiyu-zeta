import type { Context } from '@deepseek-ai/cordis';
import { extname, resolve } from 'node:path';
import type { Logger } from '../types.ts';

export type ForwardItemType = 'text' | 'image' | 'file' | 'voice' | 'video' | 'forward' | 'unknown';

export interface ParsedForwardItem {
  type: ForwardItemType;
  senderName: string;
  senderId?: string;
  timeText?: string;
  text?: string;
  url?: string;
  filename?: string;
  forwardId?: string;
  items?: ParsedForwardItem[];
}

export interface ParsedForwardSummary {
  forwardId?: string;
  totalItems: number;
  textSummary: string;
  imageUrls: Array<{ filename: string; url: string }>;
}

const FORWARD_TEXT_CAP = 6000;

function pickString(obj: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return undefined;
}

function normalizeItems(raw: unknown, depth = 0): ParsedForwardItem[] {
  if (!Array.isArray(raw) || depth > 5) return [];
  const result: ParsedForwardItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const senderObj = (obj.sender && typeof obj.sender === 'object' ? obj.sender : obj.author) as Record<string, unknown> | undefined;
    const senderName =
      pickString(obj, 'senderName', 'sender_name', 'nickname', 'nick', 'username')
      ?? (senderObj ? pickString(senderObj, 'nickname', 'nick', 'username', 'name', 'user_openid', 'id') : undefined)
      ?? '成员';
    const senderId = senderObj ? pickString(senderObj, 'user_openid', 'member_openid', 'id', 'uin') : pickString(obj, 'senderId', 'sender_id');
    const timeText = pickString(obj, 'timestamp', 'time', 'created_at');

    const attachments = Array.isArray(obj.attachments) ? obj.attachments : [];
    const content = pickString(obj, 'content', 'text', 'summary');
    const nested = Array.isArray(obj.messages) ? obj.messages : Array.isArray(obj.items) ? obj.items : undefined;

    if (nested?.length) {
      result.push({
        type: 'forward',
        senderName,
        senderId,
        timeText,
        text: content,
        forwardId: pickString(obj, 'id', 'res_id', 'forward_id'),
        items: normalizeItems(nested, depth + 1),
      });
      continue;
    }

    if (attachments.length) {
      if (content) {
        result.push({ type: 'text', senderName, senderId, timeText, text: content });
      }
      for (const rawAtt of attachments) {
        if (!rawAtt || typeof rawAtt !== 'object') continue;
        const att = rawAtt as Record<string, unknown>;
        const ct = (pickString(att, 'content_type', 'contentType', 'type') || '').toLowerCase();
        const url = pickString(att, 'url', 'file_url');
        const filename = pickString(att, 'filename', 'name') || (url ? `forward${extname(url.split('?')[0] || '') || ''}` : 'attachment');
        let itemType: ForwardItemType = 'file';
        if (ct.startsWith('image/') || ct === 'image') itemType = 'image';
        else if (ct.startsWith('audio/') || ct === 'voice') itemType = 'voice';
        else if (ct.startsWith('video/') || ct === 'video') itemType = 'video';
        result.push({
          type: itemType,
          senderName,
          senderId,
          timeText,
          url,
          filename,
          text: pickString(att, 'asr_refer_text', 'asrText'),
        });
      }
      continue;
    }

    if (content) {
      result.push({ type: 'text', senderName, senderId, timeText, text: content });
    }
  }
  return result;
}

function renderItems(items: ParsedForwardItem[], imageUrls: Array<{ filename: string; url: string }>, indent = ''): string[] {
  const lines: string[] = [];
  for (const item of items) {
    const prefix = item.timeText ? `${indent}[${item.senderName} ${item.timeText}]` : `${indent}[${item.senderName}]`;
    if (item.type === 'text') {
      lines.push(`${prefix}: ${item.text || ''}`);
    } else if (item.type === 'image') {
      const label = item.filename || `image-${imageUrls.length + 1}.jpg`;
      if (item.url) imageUrls.push({ filename: label, url: item.url });
      lines.push(`${prefix}: [图片 ${label}]`);
    } else if (item.type === 'voice') {
      lines.push(`${prefix}: [语音${item.text ? `: ${item.text}` : ''}]`);
    } else if (item.type === 'video') {
      lines.push(`${prefix}: [视频 ${item.filename || ''}]`);
    } else if (item.type === 'file') {
      lines.push(`${prefix}: [文件 ${item.filename || ''}]`);
    } else if (item.type === 'forward') {
      lines.push(`${prefix}: [合并转发${item.forwardId ? ` ${item.forwardId}` : ''}]`);
      if (item.items?.length) {
        lines.push(...renderItems(item.items, imageUrls, `${indent}  `));
      }
    }
  }
  return lines;
}

export function summarizeForwardedRaw(rawPayload: unknown): ParsedForwardSummary | undefined {
  if (!rawPayload || typeof rawPayload !== 'object') return undefined;
  const obj = rawPayload as Record<string, unknown>;
  const candidates =
    obj.forward_messages
    ?? obj.forwardMessages
    ?? obj.messages
    ?? (obj.forward && typeof obj.forward === 'object' ? (obj.forward as Record<string, unknown>).messages : undefined)
    ?? (obj.raw && typeof obj.raw === 'object' ? (obj.raw as Record<string, unknown>).messages : undefined);

  const items = normalizeItems(candidates);
  if (!items.length) return undefined;

  const imageUrls: Array<{ filename: string; url: string }> = [];
  const lines = renderItems(items, imageUrls);
  const joined = lines.join('\n');
  return {
    forwardId: pickString(obj, 'forward_id', 'res_id'),
    totalItems: items.length,
    textSummary: joined.length > FORWARD_TEXT_CAP ? `${joined.slice(0, FORWARD_TEXT_CAP)}\n...(合并转发过长已截断)` : joined,
    imageUrls,
  };
}

export interface ForwardToolHost {
  readonly ctx: Context;
  resolveApiGateway(): { get<T = unknown>(path: string, query?: Record<string, string | number | boolean>): Promise<T> } | undefined;
  logger?: Logger;
}

export function registerForwardTool(host: ForwardToolHost): void {
  const tools = host.ctx.get('tools') as { register(def: unknown): unknown } | undefined;
  if (!tools) return;
  tools.register({
    name: 'qq_read_forward',
    description: '读取 QQ 合并转发消息的详细内容（仅在消息包含转发记录 ID 时使用）',
    parameters: {
      type: 'object',
      properties: {
        forwardId: { type: 'string', description: '合并转发 ID（res_id）' },
        scope: { type: 'string', enum: ['c2c', 'group'], description: '会话类型' },
        targetId: { type: 'string', description: '好友或群 OpenID' },
      },
      required: ['forwardId'],
    },
    output: {
      schema: { type: 'object' },
      render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    execute: async (args: { forwardId: string; scope?: 'c2c' | 'group'; targetId?: string }) => {
      const api = host.resolveApiGateway();
      if (!api) return { ok: false, error: '当前 QQ 网关未连接，无法拉取合并转发内容' };
      const endpoints = [
        `/v2/messages/${encodeURIComponent(args.forwardId)}/forward`,
        ...(args.scope === 'group' && args.targetId
          ? [`/v2/groups/${encodeURIComponent(args.targetId)}/messages/${encodeURIComponent(args.forwardId)}`]
          : []),
        ...(args.scope === 'c2c' && args.targetId
          ? [`/v2/users/${encodeURIComponent(args.targetId)}/messages/${encodeURIComponent(args.forwardId)}`]
          : []),
      ];
      for (const path of endpoints) {
        try {
          const payload = await api.get<unknown>(path);
          const summary = summarizeForwardedRaw(payload);
          if (summary) return { ok: true, ...summary };
        } catch {
          // Try next known QQ Bot endpoint shape
        }
      }
      return { ok: false, error: '当前 QQ Bot API 未返回可解析的合并转发明细' };
    },
  });
}

export function resolveAttachmentDisplayName(filePath: string): string {
  return resolve(filePath).split(/[\\/]/).pop() || filePath;
}

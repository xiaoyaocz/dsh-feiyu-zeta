import { extname, resolve } from 'node:path';
import { isQqCdnUrl, normalizeDownloadUrl } from "./downloader.js";
const FORWARD_TEXT_CAP = 8000;
const MAX_FORWARD_DEPTH = 8;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']);
const VOICE_EXTS = new Set(['.silk', '.slk', '.amr', '.wav', '.mp3', '.ogg', '.m4a', '.aac', '.flac']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi']);
function pickString(obj, ...keys) {
    for (const key of keys) {
        const val = obj[key];
        if (typeof val === 'string' && val.trim())
            return val.trim();
    }
    return undefined;
}
function cleanExtractedUrl(raw) {
    const stripped = raw.trim().replace(/[)\]>'"，。；,]+$/gu, '');
    return normalizeDownloadUrl(stripped);
}
function mimeFromFilenameOrKind(filename, kind, explicitCt) {
    if (explicitCt && explicitCt.includes('/'))
        return explicitCt.toLowerCase();
    const ext = extname((filename || '').split('?')[0] || '').toLowerCase();
    if (ext === '.png')
        return 'image/png';
    if (ext === '.jpg' || ext === '.jpeg')
        return 'image/jpeg';
    if (ext === '.gif')
        return 'image/gif';
    if (ext === '.webp')
        return 'image/webp';
    if (ext === '.bmp')
        return 'image/bmp';
    if (ext === '.wav')
        return 'audio/wav';
    if (ext === '.mp3')
        return 'audio/mpeg';
    if (ext === '.ogg')
        return 'audio/ogg';
    if (ext === '.silk' || ext === '.slk')
        return 'audio/silk';
    if (ext === '.mp4')
        return 'video/mp4';
    if (kind === 'image')
        return 'image/jpeg';
    if (kind === 'voice')
        return 'audio/silk';
    if (kind === 'video')
        return 'video/mp4';
    return 'application/octet-stream';
}
function inferKindFromTypeLabel(typeLabel, filename) {
    const t = typeLabel.trim().toLowerCase();
    if (t.includes('图') || t.includes('表情') || t.includes('image') || t.startsWith('image/'))
        return 'image';
    if (t.includes('语音') || t.includes('音频') || t.includes('voice') || t.startsWith('audio/'))
        return 'voice';
    if (t.includes('视频') || t.includes('video') || t.startsWith('video/'))
        return 'video';
    if (t.includes('转发') || t.includes('聊天记录') || t.includes('forward'))
        return 'forward';
    const ext = extname((filename || '').split('?')[0] || '').toLowerCase();
    if (IMAGE_EXTS.has(ext))
        return 'image';
    if (VOICE_EXTS.has(ext))
        return 'voice';
    if (VIDEO_EXTS.has(ext))
        return 'video';
    return 'file';
}
function isNestedPlaceholderLine(trimmed) {
    if (/^\[(?:群聊的聊天记录|聊天记录|合并转发|转发消息|逐条转发)\]$/u.test(trimmed))
        return true;
    if (/^\[消息内容\]\s*\[(?:群聊的聊天记录|聊天记录|合并转发|转发消息)\]$/u.test(trimmed))
        return true;
    return false;
}
function indentLength(line) {
    const m = /^\s*/.exec(line);
    return m ? m[0].length : 0;
}
function hasExpansionShortlyAfter(lines, fromIdx) {
    const baseIndent = indentLength(lines[fromIdx]);
    let checked = 0;
    for (let j = fromIdx + 1; j < lines.length && checked < 6; j += 1) {
        const raw = lines[j];
        const nextTrim = raw.trim();
        if (!nextTrim)
            continue;
        checked += 1;
        const nextIndent = indentLength(raw);
        if (/^\[(?:关联消息|转发内容|子消息)\]/u.test(nextTrim)) {
            return true;
        }
        if (/^---\s*第\s*\d+\s*条/u.test(nextTrim) || /^===\s*消息\s*\d+/u.test(nextTrim)) {
            // Only treat as inner expansion if more deeply indented than the placeholder line
            return nextIndent > baseIndent;
        }
        if (nextIndent > baseIndent && /^(?:---|\[发送者\]|\[消息内容\]|\[附件)/u.test(nextTrim)) {
            return true;
        }
        if (/^\[消息类型\]/u.test(nextTrim))
            continue;
    }
    return false;
}
export function extractInlineAttachmentsFromText(text) {
    const attachments = [];
    const seenUrls = new Set();
    const forwardIds = new Set();
    let hasUnexpandedNestedForward = false;
    if (!text || typeof text !== 'string') {
        return { attachments: [], forwardIds: [], hasUnexpandedNestedForward: false };
    }
    const pushAtt = (att) => {
        const cleanUrl = cleanExtractedUrl(att.url);
        if (!cleanUrl || !/^https?:\/\//iu.test(cleanUrl) || seenUrls.has(cleanUrl))
            return;
        seenUrls.add(cleanUrl);
        attachments.push({ ...att, url: cleanUrl });
    };
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed)
            continue;
        if (isNestedPlaceholderLine(trimmed) && !hasExpansionShortlyAfter(lines, i)) {
            hasUnexpandedNestedForward = true;
        }
        // Extract any res_id / forward_id hints
        for (const idMatch of trimmed.matchAll(/\b(?:res_?id|m_resid|forward_?id)\s*[:=]\s*["']?([A-Za-z0-9+/=_-]{6,180})["']?/giu)) {
            if (idMatch[1])
                forwardIds.add(idMatch[1]);
        }
        // Parse QQ serialized attachment lines: `[附件1] 类型:图片 文件名:xxx.jpg 尺寸:1920x1440 大小:243.0KB URL:https://...`
        if (/\[附件\d*\]/u.test(trimmed)) {
            const urlMatch = /(?:URL|链接)\s*[:：]\s*((?:https?:)?\/\/[^\s\]"'<>]+)/iu.exec(trimmed);
            if (urlMatch?.[1]) {
                const typeMatch = /类型\s*[:：]\s*([^\s]+)/iu.exec(trimmed);
                const nameMatch = /文件名\s*[:：]\s*([^\s]+)/iu.exec(trimmed);
                const dimMatch = /尺寸\s*[:：]\s*(\d+)\s*[xX×]\s*(\d+)/u.exec(trimmed);
                const asrMatch = /(?:语音转文字|转写|ASR)\s*[:：]\s*(.+?)(?=\s+(?:URL|链接)\s*[:：]|$)/iu.exec(trimmed);
                const filename = nameMatch?.[1]?.trim();
                const kind = inferKindFromTypeLabel(typeMatch?.[1] || '', filename);
                const contentType = mimeFromFilenameOrKind(filename, kind, typeMatch?.[1]);
                pushAtt({
                    kind,
                    contentType,
                    filename: filename || (kind === 'image' ? `qq-forward-${attachments.length + 1}.jpg` : undefined),
                    url: urlMatch[1],
                    width: dimMatch ? Number(dimMatch[1]) : undefined,
                    height: dimMatch ? Number(dimMatch[2]) : undefined,
                    asrText: asrMatch?.[1]?.trim(),
                });
                continue;
            }
        }
        // Fallback: standalone QQ CDN URLs embedded anywhere in forwarded/quoted text
        for (const urlHit of trimmed.matchAll(/(?:https?:)?\/\/[^\s\]"'<>]+/giu)) {
            const candidate = cleanExtractedUrl(urlHit[0]);
            if (!isQqCdnUrl(candidate))
                continue;
            if (seenUrls.has(candidate))
                continue;
            const ext = extname(candidate.split('?')[0] || '').toLowerCase();
            let kind = 'image';
            if (VOICE_EXTS.has(ext) || candidate.includes('voice'))
                kind = 'voice';
            else if (VIDEO_EXTS.has(ext))
                kind = 'video';
            else if (ext && !IMAGE_EXTS.has(ext) && ['.pdf', '.txt', '.json', '.xml', '.docx', '.xlsx', '.zip'].includes(ext))
                kind = 'file';
            pushAtt({
                kind,
                contentType: mimeFromFilenameOrKind(ext ? `file${ext}` : undefined, kind),
                filename: ext ? `qq-forward-${attachments.length + 1}${ext}` : `qq-forward-${attachments.length + 1}.jpg`,
                url: candidate,
            });
        }
    }
    return {
        attachments,
        forwardIds: [...forwardIds],
        hasUnexpandedNestedForward,
    };
}
export function rewriteInlineAttachmentUrls(text, replacements) {
    if (!text || !replacements.size)
        return text;
    let result = text;
    for (const [rawUrl, replacementNote] of replacements.entries()) {
        if (!rawUrl || !replacementNote)
            continue;
        const escapedAmp = rawUrl.replaceAll('&', '&amp;');
        for (const variant of new Set([rawUrl, escapedAmp])) {
            for (const prefix of ['URL:', 'URL：', '链接:', '链接：']) {
                result = result.replaceAll(`${prefix}${variant}`, replacementNote);
            }
            if (result.includes(variant)) {
                result = result.replaceAll(variant, replacementNote);
            }
        }
    }
    return result;
}
function decodeXmlEntities(text) {
    return text
        .replaceAll('&amp;', '&')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&apos;', "'");
}
function normalizeItems(raw, depth = 0, seen = new WeakSet()) {
    if (!raw || typeof raw !== 'object' || depth > MAX_FORWARD_DEPTH)
        return [];
    if (seen.has(raw))
        return [];
    seen.add(raw);
    if (!Array.isArray(raw)) {
        const obj = raw;
        const arr = obj.forward_messages
            ?? obj.forwardMessages
            ?? obj.messages
            ?? obj.msg_elements
            ?? obj.msgElements
            ?? obj.sub_elements
            ?? obj.subElements
            ?? obj.elements
            ?? obj.items
            ?? obj.nodes
            ?? obj.children;
        return Array.isArray(arr) ? normalizeItems(arr, depth, seen) : [];
    }
    const result = [];
    for (const entry of raw) {
        if (!entry || typeof entry !== 'object')
            continue;
        const obj = entry;
        const senderObj = (obj.sender && typeof obj.sender === 'object' ? obj.sender : obj.author);
        const senderName = pickString(obj, 'senderName', 'sender_name', 'nickname', 'nick', 'username', 'title')
            ?? (senderObj ? pickString(senderObj, 'nickname', 'nick', 'username', 'name', 'user_openid', 'member_openid', 'id') : undefined)
            ?? '成员';
        const senderId = senderObj
            ? pickString(senderObj, 'user_openid', 'member_openid', 'id', 'uin')
            : pickString(obj, 'senderId', 'sender_id', 'user_openid', 'member_openid');
        const timeText = pickString(obj, 'timestamp', 'time', 'created_at');
        const content = pickString(obj, 'content', 'text', 'summary', 'raw_content');
        const rawNested = (Array.isArray(obj.messages) && obj.messages)
            || (Array.isArray(obj.items) && obj.items)
            || (Array.isArray(obj.sub_elements) && obj.sub_elements)
            || (Array.isArray(obj.subElements) && obj.subElements)
            || (Array.isArray(obj.msg_elements) && obj.msg_elements)
            || (Array.isArray(obj.msgElements) && obj.msgElements)
            || (Array.isArray(obj.elements) && obj.elements)
            || (Array.isArray(obj.children) && obj.children)
            || (Array.isArray(obj.nodes) && obj.nodes)
            || (obj.forward && typeof obj.forward === 'object' ? obj.forward : undefined)
            || (obj.multi_msg && typeof obj.multi_msg === 'object' ? obj.multi_msg : undefined)
            || (obj.ref_msg && typeof obj.ref_msg === 'object' ? obj.ref_msg : undefined)
            || (obj.quoted_msg && typeof obj.quoted_msg === 'object' ? obj.quoted_msg : undefined);
        const attachments = Array.isArray(obj.attachments) ? obj.attachments : [];
        // Check if text itself holds Ark/MultiMsg XML or serialized nested chat records
        let textDerivedItems;
        if (content) {
            const parsedInner = parseMultiMsgTextOrXml(content, depth + 1);
            if (parsedInner) {
                result.push({
                    type: 'forward',
                    senderName,
                    senderId,
                    timeText,
                    forwardId: parsedInner.forwardId ?? pickString(obj, 'id', 'res_id', 'forward_id', 'm_resid'),
                    items: [
                        {
                            type: 'text',
                            senderName,
                            senderId,
                            timeText,
                            text: parsedInner.textSummary,
                        },
                        ...parsedInner.attachments.map((att) => ({
                            type: att.kind,
                            senderName,
                            senderId,
                            timeText,
                            url: att.url,
                            contentType: att.contentType,
                            filename: att.filename,
                            text: att.asrText,
                        })),
                    ],
                });
                continue;
            }
            const inline = extractInlineAttachmentsFromText(content);
            if (inline.attachments.length > 0) {
                textDerivedItems = inline.attachments.map((att) => ({
                    type: att.kind,
                    senderName,
                    senderId,
                    timeText,
                    url: att.url,
                    contentType: att.contentType,
                    filename: att.filename,
                    text: att.asrText,
                }));
            }
        }
        if (rawNested) {
            const nestedItems = normalizeItems(rawNested, depth + 1, seen);
            if (nestedItems.length > 0) {
                if (content) {
                    result.push({ type: 'text', senderName, senderId, timeText, text: content });
                }
                result.push({
                    type: 'forward',
                    senderName,
                    senderId,
                    timeText,
                    forwardId: pickString(obj, 'id', 'res_id', 'forward_id', 'm_resid'),
                    items: nestedItems,
                });
                continue;
            }
        }
        if (attachments.length) {
            if (content) {
                result.push({ type: 'text', senderName, senderId, timeText, text: content });
            }
            for (const rawAtt of attachments) {
                if (!rawAtt || typeof rawAtt !== 'object')
                    continue;
                const att = rawAtt;
                const ct = (pickString(att, 'content_type', 'contentType', 'type') || '').toLowerCase();
                const url = pickString(att, 'url', 'file_url', 'voice_wav_url');
                const filename = pickString(att, 'filename', 'name') || (url ? `forward${extname(cleanExtractedUrl(url).split('?')[0] || '') || ''}` : 'attachment');
                let itemType = 'file';
                if (ct.startsWith('image/') || ct === 'image')
                    itemType = 'image';
                else if (ct.startsWith('audio/') || ct === 'voice')
                    itemType = 'voice';
                else if (ct.startsWith('video/') || ct === 'video')
                    itemType = 'video';
                result.push({
                    type: itemType,
                    senderName,
                    senderId,
                    timeText,
                    url: url ? cleanExtractedUrl(url) : undefined,
                    contentType: ct || mimeFromFilenameOrKind(filename, itemType),
                    filename,
                    text: pickString(att, 'asr_refer_text', 'asrText'),
                });
            }
            if (textDerivedItems?.length)
                result.push(...textDerivedItems);
            continue;
        }
        if (content) {
            result.push({ type: 'text', senderName, senderId, timeText, text: content });
        }
        if (textDerivedItems?.length) {
            result.push(...textDerivedItems);
        }
    }
    return result;
}
function buildSummaryFromItems(items, forwardId, extraForwardIds = []) {
    if (!items.length)
        return undefined;
    const imageUrls = [];
    const attachments = [];
    const seenAttUrls = new Set();
    const forwardIds = new Set(extraForwardIds);
    if (forwardId)
        forwardIds.add(forwardId);
    const pushCollectedAtt = (att) => {
        const clean = cleanExtractedUrl(att.url);
        if (!clean || !/^https?:\/\//iu.test(clean) || seenAttUrls.has(clean))
            return;
        seenAttUrls.add(clean);
        attachments.push({ ...att, url: clean });
        if (att.kind === 'image') {
            imageUrls.push({ filename: att.filename || `image-${imageUrls.length + 1}.jpg`, url: clean });
        }
    };
    let hasUnexpanded = false;
    const renderLines = (list, indent = '') => {
        const lines = [];
        for (const item of list) {
            const prefix = item.timeText ? `${indent}[${item.senderName} ${item.timeText}]` : `${indent}[${item.senderName}]`;
            if (item.forwardId)
                forwardIds.add(item.forwardId);
            if (item.type === 'text') {
                const txt = item.text || '';
                lines.push(`${prefix}: ${txt}`);
                const inline = extractInlineAttachmentsFromText(txt);
                for (const id of inline.forwardIds)
                    forwardIds.add(id);
                for (const a of inline.attachments)
                    pushCollectedAtt(a);
                if (inline.hasUnexpandedNestedForward)
                    hasUnexpanded = true;
            }
            else if (item.type === 'image') {
                const label = item.filename || `image-${imageUrls.length + 1}.jpg`;
                if (item.url) {
                    pushCollectedAtt({
                        kind: 'image',
                        contentType: item.contentType || mimeFromFilenameOrKind(label, 'image'),
                        filename: label,
                        url: item.url,
                    });
                }
                lines.push(`${prefix}: [图片 ${label}]`);
            }
            else if (item.type === 'voice') {
                if (item.url) {
                    pushCollectedAtt({
                        kind: 'voice',
                        contentType: item.contentType || mimeFromFilenameOrKind(item.filename, 'voice'),
                        filename: item.filename || `voice-${attachments.length + 1}.silk`,
                        url: item.url,
                        asrText: item.text,
                    });
                }
                lines.push(`${prefix}: [语音${item.text ? `: ${item.text}` : ''}]`);
            }
            else if (item.type === 'video') {
                if (item.url) {
                    pushCollectedAtt({
                        kind: 'video',
                        contentType: item.contentType || mimeFromFilenameOrKind(item.filename, 'video'),
                        filename: item.filename || `video-${attachments.length + 1}.mp4`,
                        url: item.url,
                    });
                }
                lines.push(`${prefix}: [视频 ${item.filename || ''}]`);
            }
            else if (item.type === 'file') {
                if (item.url) {
                    pushCollectedAtt({
                        kind: 'file',
                        contentType: item.contentType || mimeFromFilenameOrKind(item.filename, 'file'),
                        filename: item.filename || `file-${attachments.length + 1}`,
                        url: item.url,
                    });
                }
                lines.push(`${prefix}: [文件 ${item.filename || ''}]`);
            }
            else if (item.type === 'forward') {
                lines.push(`${prefix}: [合并转发${item.forwardId ? ` ${item.forwardId}` : ''}]`);
                if (item.items?.length) {
                    lines.push(...renderLines(item.items, `${indent}  `));
                }
                else {
                    hasUnexpanded = true;
                }
            }
        }
        return lines;
    };
    const lines = renderLines(items);
    const joined = lines.join('\n');
    return {
        forwardId: forwardId || [...forwardIds][0],
        forwardIds: [...forwardIds],
        totalItems: items.length,
        textSummary: joined.length > FORWARD_TEXT_CAP ? `${joined.slice(0, FORWARD_TEXT_CAP)}\n...(合并转发过长已截断)` : joined,
        imageUrls,
        attachments,
        hasUnexpandedNestedForward: hasUnexpanded,
    };
}
export function parseMultiMsgTextOrXml(rawText, depth = 0) {
    if (!rawText || typeof rawText !== 'string' || depth > MAX_FORWARD_DEPTH)
        return undefined;
    const trimmed = rawText.trim();
    // 1. JSON (Ark com.tencent.multimsg or forward payload)
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && typeof parsed === 'object') {
                const obj = parsed;
                if (obj.app === 'com.tencent.multimsg' || (obj.meta && typeof obj.meta === 'object' && 'detail' in obj.meta)) {
                    const detail = (obj.meta?.detail ?? {});
                    const resid = pickString(detail, 'resid', 'res_id', 'm_resid');
                    const source = pickString(detail, 'source') || '聊天记录';
                    const news = Array.isArray(detail.news)
                        ? detail.news
                            .map((n) => (n && typeof n === 'object' ? pickString(n, 'text') : undefined))
                            .filter((x) => Boolean(x))
                        : [];
                    const innerMessages = Array.isArray(detail.messages)
                        ? normalizeItems(detail.messages, depth + 1)
                        : Array.isArray(obj.messages)
                            ? normalizeItems(obj.messages, depth + 1)
                            : [];
                    if (innerMessages.length) {
                        return buildSummaryFromItems(innerMessages, resid);
                    }
                    if (news.length || resid) {
                        const lines = [`[${source}${resid ? ` (res_id=${resid})` : ''}]`, ...news.map((line) => `- ${line}`)];
                        const hasNestedHint = news.some((n) => /\[(?:聊天记录|合并转发|转发消息)\]/u.test(n));
                        return {
                            forwardId: resid,
                            forwardIds: resid ? [resid] : [],
                            totalItems: news.length || 1,
                            textSummary: lines.join('\n'),
                            imageUrls: [],
                            attachments: [],
                            hasUnexpandedNestedForward: hasNestedHint || (news.length === 0 && Boolean(resid)),
                        };
                    }
                }
                const summary = summarizeForwardedRaw(parsed);
                if (summary)
                    return summary;
            }
        }
        catch {
            // Not valid JSON
        }
    }
    // 2. QQ MultiMsg XML (<msg serviceID="35" ...>)
    if (trimmed.includes('<msg') && (trimmed.includes('serviceID="35"') || trimmed.includes("serviceID='35'") || trimmed.includes('m_resid'))) {
        const residMatch = /\bm_resid=["']([^"']+)["']/iu.exec(trimmed) || /\bresid=["']([^"']+)["']/iu.exec(trimmed);
        const resid = residMatch?.[1]?.trim();
        const lines = [];
        for (const m of trimmed.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/giu)) {
            const val = decodeXmlEntities(m[1] || '').trim();
            if (val)
                lines.push(val);
        }
        const inline = extractInlineAttachmentsFromText(decodeXmlEntities(trimmed));
        const uniqueLines = [...new Set(lines)].filter(Boolean);
        if (uniqueLines.length || resid || inline.attachments.length) {
            const hasNestedHint = uniqueLines.some((l) => /\[(?:聊天记录|合并转发|转发消息)\]/u.test(l));
            return {
                forwardId: resid,
                forwardIds: resid ? [resid, ...inline.forwardIds] : inline.forwardIds,
                totalItems: uniqueLines.length || inline.attachments.length || 1,
                textSummary: uniqueLines.join('\n') || `[聊天记录${resid ? ` res_id=${resid}` : ''}]`,
                imageUrls: inline.attachments.filter((a) => a.kind === 'image').map((a, idx) => ({
                    filename: a.filename || `image-${idx + 1}.jpg`,
                    url: a.url,
                })),
                attachments: inline.attachments,
                hasUnexpandedNestedForward: hasNestedHint || inline.hasUnexpandedNestedForward || (uniqueLines.length <= 1 && Boolean(resid)),
            };
        }
    }
    return undefined;
}
export function extractAllMsgElements(msgElements, rawPayload) {
    const textParts = [];
    const seenTexts = new Set();
    const attachments = [];
    const seenUrls = new Set();
    const forwardIds = new Set();
    let hasUnexpandedNestedForward = false;
    const visited = new WeakSet();
    const pushText = (t) => {
        const clean = t.trim();
        if (!clean || seenTexts.has(clean))
            return;
        seenTexts.add(clean);
        textParts.push(clean);
    };
    const pushAtt = (att) => {
        const cleanUrl = cleanExtractedUrl(att.url);
        if (!cleanUrl || !/^https?:\/\//iu.test(cleanUrl) || seenUrls.has(cleanUrl))
            return;
        seenUrls.add(cleanUrl);
        attachments.push({ ...att, url: cleanUrl });
    };
    const visit = (node, depth) => {
        if (!node || depth > MAX_FORWARD_DEPTH)
            return;
        if (Array.isArray(node)) {
            for (const el of node)
                visit(el, depth);
            return;
        }
        if (typeof node !== 'object')
            return;
        if (visited.has(node))
            return;
        visited.add(node);
        const obj = node;
        if (typeof obj.content === 'string' && obj.content.trim()) {
            const multi = parseMultiMsgTextOrXml(obj.content, depth + 1);
            if (multi) {
                pushText(multi.textSummary);
                for (const fid of multi.forwardIds)
                    forwardIds.add(fid);
                for (const a of multi.attachments)
                    pushAtt(a);
                if (multi.hasUnexpandedNestedForward)
                    hasUnexpandedNestedForward = true;
            }
            else {
                pushText(obj.content);
                const inline = extractInlineAttachmentsFromText(obj.content);
                for (const fid of inline.forwardIds)
                    forwardIds.add(fid);
                for (const a of inline.attachments)
                    pushAtt(a);
                if (inline.hasUnexpandedNestedForward)
                    hasUnexpandedNestedForward = true;
            }
        }
        if (Array.isArray(obj.attachments)) {
            for (const rawAtt of obj.attachments) {
                if (!rawAtt || typeof rawAtt !== 'object')
                    continue;
                const att = rawAtt;
                const ct = (pickString(att, 'content_type', 'contentType', 'type') || '').toLowerCase();
                const rawUrl = pickString(att, 'url', 'file_url', 'voice_wav_url');
                if (!rawUrl)
                    continue;
                const filename = pickString(att, 'filename', 'name');
                const kind = inferKindFromTypeLabel(ct, filename);
                pushAtt({
                    kind,
                    contentType: mimeFromFilenameOrKind(filename, kind, ct),
                    filename: filename || (kind === 'image' ? `quoted-${attachments.length + 1}.jpg` : undefined),
                    url: rawUrl,
                    asrText: pickString(att, 'asr_refer_text', 'asrText'),
                    voiceWavUrl: pickString(att, 'voice_wav_url', 'voiceWavUrl'),
                    width: typeof att.width === 'number' ? att.width : undefined,
                    height: typeof att.height === 'number' ? att.height : undefined,
                    size: typeof att.size === 'number' ? att.size : undefined,
                });
            }
        }
        for (const idKey of ['forward_id', 'res_id', 'resid', 'm_resid']) {
            const val = obj[idKey];
            if (typeof val === 'string' && val.trim())
                forwardIds.add(val.trim());
        }
        const nestedKeys = [
            'msg_elements',
            'msgElements',
            'sub_elements',
            'subElements',
            'elements',
            'children',
            'nodes',
            'forward_messages',
            'forwardMessages',
            'messages',
            'items',
            'forward',
            'multi_msg',
            'ref_msg',
            'quoted_msg',
            'ark',
        ];
        for (const k of nestedKeys) {
            const child = obj[k];
            if (child && typeof child === 'object')
                visit(child, depth + 1);
        }
    };
    visit(msgElements, 0);
    if (rawPayload && typeof rawPayload === 'object') {
        const rawObj = rawPayload;
        for (const key of ['msg_elements', 'msgElements', 'forward', 'forward_messages', 'forwardMessages', 'ark']) {
            if (rawObj[key])
                visit(rawObj[key], 1);
        }
    }
    return {
        ...(textParts.length ? { combinedText: textParts.join('\n') } : {}),
        attachments,
        forwardIds: [...forwardIds],
        hasUnexpandedNestedForward,
    };
}
export function summarizeForwardedRaw(rawPayload) {
    if (!rawPayload)
        return undefined;
    if (typeof rawPayload === 'string') {
        return parseMultiMsgTextOrXml(rawPayload, 0);
    }
    if (typeof rawPayload !== 'object')
        return undefined;
    const obj = rawPayload;
    const rootForwardId = pickString(obj, 'forward_id', 'res_id', 'resid', 'm_resid');
    // Check ark string/object directly if present
    if (obj.ark && typeof obj.ark === 'object') {
        const arkSummary = parseMultiMsgTextOrXml(JSON.stringify(obj.ark), 0);
        if (arkSummary)
            return arkSummary;
    }
    const candidates = obj.forward_messages
        ?? obj.forwardMessages
        ?? obj.messages
        ?? obj.items
        ?? obj.nodes
        ?? obj.msg_elements
        ?? obj.msgElements
        ?? (obj.forward && typeof obj.forward === 'object' ? obj.forward : undefined)
        ?? (obj.multi_msg && typeof obj.multi_msg === 'object' ? obj.multi_msg : undefined)
        ?? (obj.data && typeof obj.data === 'object' ? obj.data : undefined)
        ?? (obj.raw && typeof obj.raw === 'object' ? obj.raw : undefined);
    if (candidates) {
        const items = normalizeItems(candidates);
        const summary = buildSummaryFromItems(items, rootForwardId);
        if (summary)
            return summary;
    }
    // Fallback: inspect msg_elements text & nested structure directly
    const extracted = extractAllMsgElements(obj.msg_elements ?? obj.msgElements, obj);
    if (extracted.attachments.length || extracted.forwardIds.length || (extracted.combinedText && (extracted.combinedText.includes('[关联消息]') || extracted.combinedText.includes('--- 第')))) {
        return {
            forwardId: rootForwardId || extracted.forwardIds[0],
            forwardIds: rootForwardId ? [...new Set([rootForwardId, ...extracted.forwardIds])] : extracted.forwardIds,
            totalItems: Math.max(1, extracted.attachments.length),
            textSummary: extracted.combinedText || `[合并转发${rootForwardId ? ` ${rootForwardId}` : ''}]`,
            imageUrls: extracted.attachments
                .filter((a) => a.kind === 'image')
                .map((a, idx) => ({ filename: a.filename || `image-${idx + 1}.jpg`, url: a.url })),
            attachments: extracted.attachments,
            hasUnexpandedNestedForward: extracted.hasUnexpandedNestedForward,
        };
    }
    return undefined;
}
export function tryParseNestedForwardBytes(bytes, filename, contentType) {
    if (!bytes.byteLength || bytes.byteLength > 512 * 1024)
        return undefined;
    const ext = extname(filename).toLowerCase();
    const ct = contentType.toLowerCase();
    const looksTextLike = ct.includes('json')
        || ct.includes('xml')
        || ct.startsWith('text/')
        || ext === '.json'
        || ext === '.xml'
        || ext === '.txt'
        || ct === 'application/octet-stream';
    if (!looksTextLike)
        return undefined;
    const text = Buffer.from(bytes).toString('utf8').trim();
    if (!text)
        return undefined;
    if (text.startsWith('{') || text.startsWith('[') || text.includes('<msg')) {
        return parseMultiMsgTextOrXml(text, 0);
    }
    if (text.includes('[关联消息]') || text.includes('=== 消息') || text.includes('--- 第1条 ---')) {
        const inline = extractInlineAttachmentsFromText(text);
        return {
            forwardIds: inline.forwardIds,
            forwardId: inline.forwardIds[0],
            totalItems: Math.max(1, inline.attachments.length),
            textSummary: text.slice(0, FORWARD_TEXT_CAP),
            imageUrls: inline.attachments.filter((a) => a.kind === 'image').map((a, idx) => ({
                filename: a.filename || `nested-${idx + 1}.jpg`,
                url: a.url,
            })),
            attachments: inline.attachments,
            hasUnexpandedNestedForward: inline.hasUnexpandedNestedForward,
        };
    }
    return undefined;
}
export async function fetchForwardById(api, forwardId, scope, targetId) {
    const endpoints = [
        `/v2/messages/${encodeURIComponent(forwardId)}/forward`,
        ...(scope === 'group' && targetId
            ? [`/v2/groups/${encodeURIComponent(targetId)}/messages/${encodeURIComponent(forwardId)}`]
            : []),
        ...(scope === 'c2c' && targetId
            ? [`/v2/users/${encodeURIComponent(targetId)}/messages/${encodeURIComponent(forwardId)}`]
            : []),
    ];
    for (const path of endpoints) {
        try {
            const payload = await Promise.race([
                api.get(path),
                new Promise((_res, rej) => setTimeout(() => rej(new Error('timeout')), 5000)),
            ]);
            const summary = summarizeForwardedRaw(payload);
            if (summary)
                return summary;
        }
        catch {
            // Try next known QQ Bot endpoint shape
        }
    }
    return undefined;
}
export function registerForwardTool(host) {
    const tools = host.ctx.get('tools');
    if (!tools)
        return;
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
            render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
        },
        execute: async (args) => {
            const api = host.resolveApiGateway();
            if (!api)
                return { ok: false, error: '当前 QQ 网关未连接，无法拉取合并转发内容' };
            const summary = await fetchForwardById(api, args.forwardId, args.scope, args.targetId);
            if (summary)
                return { ok: true, ...summary };
            return { ok: false, error: '当前 QQ Bot API 未返回可解析的合并转发明细' };
        },
    });
}
export function resolveAttachmentDisplayName(filePath) {
    return resolve(filePath).split(/[\\/]/).pop() || filePath;
}
//# sourceMappingURL=forwarded.js.map
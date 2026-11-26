import { extname } from 'node:path';
import '@deepseek-ai/dsh-attachment';
import { unzipBounded } from '../../vendor/dsh-meme/zip.js';
const TEXT_EXTENSIONS = new Set([
    '.txt', '.md', '.markdown', '.json', '.jsonl', '.csv', '.tsv', '.log',
    '.yml', '.yaml', '.toml', '.ini', '.conf', '.env', '.xml', '.html', '.htm',
    '.css', '.scss', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
    '.py', '.rb', '.go', '.rs', '.java', '.c', '.cc', '.cpp', '.h', '.hpp',
    '.sh', '.bash', '.ps1', '.sql', '.svg',
]);
const OFFICE_EXTENSIONS = new Set(['.docx', '.xlsx', '.pptx']);
const MAX_INLINE_TEXT_BYTES = 160 * 1024;
const MAX_PREVIEW_CHARS = 6000;
function decodeXmlEntities(raw) {
    return raw
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const cp = Number.parseInt(hex, 16);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
        .replace(/&#(\d+);/g, (_, dec) => {
        const cp = Number.parseInt(dec, 10);
        return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}
function stripXmlToText(xml, breakTagPattern) {
    const withBreaks = xml.replace(breakTagPattern, '\n');
    const plain = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ' '));
    return plain
        .split(/\r?\n/)
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
}
function extractOfficePreview(ext, bytes) {
    const entries = unzipBounded(bytes, {
        maxEntries: 512,
        maxEntryBytes: 2 * 1024 * 1024,
        maxTotalBytes: 8 * 1024 * 1024,
        maxArchiveBytes: 20 * 1024 * 1024,
    });
    if (ext === '.docx') {
        const doc = entries.get('word/document.xml');
        if (!doc)
            return undefined;
        const text = stripXmlToText(doc.toString('utf8'), /<\/w:p>|<w:br\b[^>]*\/>/g);
        return text.slice(0, MAX_PREVIEW_CHARS) || undefined;
    }
    if (ext === '.pptx') {
        const slides = [...entries.entries()]
            .filter(([name]) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
            .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
        const parts = [];
        for (const [name, buf] of slides.slice(0, 30)) {
            const slideText = stripXmlToText(buf.toString('utf8'), /<\/a:p>/g);
            if (slideText) {
                const label = name.replace(/^ppt\/slides\//, '');
                parts.push(`[${label}]\n${slideText}`);
            }
            if (parts.join('\n\n').length >= MAX_PREVIEW_CHARS)
                break;
        }
        return parts.join('\n\n').slice(0, MAX_PREVIEW_CHARS) || undefined;
    }
    if (ext === '.xlsx') {
        const sharedBuf = entries.get('xl/sharedStrings.xml');
        const sharedStrings = [];
        if (sharedBuf) {
            const sharedXml = sharedBuf.toString('utf8');
            for (const match of sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
                sharedStrings.push(stripXmlToText(match[1] ?? '', /<\/t>/g).replace(/\n+/g, ' '));
            }
        }
        const sheets = [...entries.entries()]
            .filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
            .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
        const parts = [];
        for (const [name, buf] of sheets.slice(0, 10)) {
            const xml = buf.toString('utf8');
            const rows = [];
            for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
                const cells = [];
                for (const cellMatch of (rowMatch[1] ?? '').matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
                    const attrs = cellMatch[1] ?? '';
                    const body = cellMatch[2] ?? '';
                    const isShared = /\bt="s"/.test(attrs);
                    const isInline = /\bt="inlineStr"/.test(attrs);
                    if (isInline) {
                        cells.push(stripXmlToText(body, /<\/t>/g).replace(/\n+/g, ' '));
                    }
                    else {
                        const valMatch = body.match(/<v>([\s\S]*?)<\/v>/);
                        const rawVal = valMatch?.[1] ?? '';
                        if (isShared) {
                            const idx = Number.parseInt(rawVal, 10);
                            cells.push(Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawVal);
                        }
                        else if (rawVal) {
                            cells.push(rawVal);
                        }
                    }
                }
                const rowLine = cells.filter((c) => c !== '').join('\t');
                if (rowLine)
                    rows.push(rowLine);
                if (rows.join('\n').length >= MAX_PREVIEW_CHARS)
                    break;
            }
            if (rows.length) {
                const label = name.replace(/^xl\/worksheets\//, '');
                parts.push(`[${label}]\n${rows.join('\n')}`);
            }
            if (parts.join('\n\n').length >= MAX_PREVIEW_CHARS)
                break;
        }
        return parts.join('\n\n').slice(0, MAX_PREVIEW_CHARS) || undefined;
    }
    return undefined;
}
function isProbablyUtf8Text(bytes) {
    const sample = bytes.subarray(0, Math.min(bytes.length, 2048));
    if (!sample.length)
        return true;
    let weird = 0;
    for (const byte of sample) {
        if (byte === 0)
            return false;
        if (byte < 0x09 || (byte > 0x0d && byte < 0x20))
            weird += 1;
    }
    return weird / sample.length < 0.05;
}
export async function processInboundFileAttachment(options) {
    let fileRef;
    try {
        const getter = options.ctx.get;
        const attachments = (getter ? getter.call(options.ctx, 'attachments') : options.ctx.attachments);
        if (attachments?.saveFile) {
            fileRef = await attachments.saveFile({
                data: options.bytes,
                name: options.filename,
            });
        }
    }
    catch {
        fileRef = undefined;
    }
    const ext = extname(options.filename).toLowerCase();
    let previewText;
    let summaryNote;
    if (OFFICE_EXTENSIONS.has(ext)) {
        try {
            previewText = extractOfficePreview(ext, options.bytes);
            if (previewText) {
                summaryNote = `已提取 ${ext.slice(1).toUpperCase()} 文档文本预览`;
            }
        }
        catch (error) {
            summaryNote = `Office 文档解析失败 (${error instanceof Error ? error.message : String(error)})，可查看本地副本 ${options.localPath}`;
        }
    }
    else if ((TEXT_EXTENSIONS.has(ext) || options.contentType.startsWith('text/'))
        && options.bytes.byteLength <= MAX_INLINE_TEXT_BYTES
        && isProbablyUtf8Text(options.bytes)) {
        const text = Buffer.from(options.bytes).toString('utf8').trim();
        if (text) {
            previewText = text.length > MAX_PREVIEW_CHARS ? `${text.slice(0, MAX_PREVIEW_CHARS)}\n...(内容已截断)` : text;
            summaryNote = '已附带文本内容预览';
        }
    }
    return {
        filename: options.filename,
        localPath: options.localPath,
        size: options.bytes.byteLength,
        fileRef,
        previewText,
        summaryNote,
    };
}
//# sourceMappingURL=file-reader.js.map
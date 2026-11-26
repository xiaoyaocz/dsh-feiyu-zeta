import { createReadStream, realpathSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { withinPath, samePath } from "../shared/utils.js";
const HANDLED = new Set(['read', 'write', 'edit', 'glob', 'grep', 'working_directory']);
const MAX_READ_BYTES = 1024 * 1024;
const MAX_WRITE_BYTES = 256 * 1024;
const MAX_SEARCH_ITEMS = 250;
const MAX_SEARCH_BYTES = 64 * 1024;
function resolveInputPath(rawPath, cwd) {
    return isAbsolute(rawPath) ? resolve(rawPath) : resolve(cwd, rawPath);
}
function globToRegex(pattern) {
    const escaped = pattern
        .replaceAll('\\', '/')
        .replace(/[.+^${}()|[\]]/gu, '\\$&')
        .replace(/\*\*/gu, '<<GLOBSTAR>>')
        .replace(/\*/gu, '[^/]*')
        .replace(/\?/gu, '[^/]')
        .replace(/<<GLOBSTAR>>/gu, '.*');
    return new RegExp(`^${escaped}$`, 'iu');
}
export class TaskFiles {
    options;
    guidance = '普通文件读取限于本聊天附件、公共素材及工作目录，作品请写入专属作品目录。';
    constructor(options) {
        this.options = options;
    }
    get artifactsDir() {
        return resolve(this.options.dataDir, 'artifacts');
    }
    handles(name) {
        return HANDLED.has(name);
    }
    safeRealpath(target) {
        try {
            return realpathSync(target);
        }
        catch {
            return undefined;
        }
    }
    isSensitiveInsideProtected(realTarget) {
        const dataReal = this.safeRealpath(this.options.dataDir) ?? resolve(this.options.dataDir);
        if (withinPath(realTarget, dataReal)) {
            const allowedPublic = [
                this.artifactsDir,
                ...this.options.readRoots(),
            ].map((r) => this.safeRealpath(r) ?? resolve(r));
            if (allowedPublic.some((r) => withinPath(realTarget, r)))
                return false;
            return true;
        }
        for (const root of this.options.protectedRoots()) {
            const realRoot = this.safeRealpath(root) ?? resolve(root);
            if (samePath(realRoot, dataReal))
                continue;
            if (withinPath(realTarget, realRoot)) {
                const readAllowed = this.options.readRoots().map((r) => this.safeRealpath(r) ?? resolve(r));
                const workAllowed = this.options.workRoots().map((r) => this.safeRealpath(r) ?? resolve(r));
                if (readAllowed.some((r) => withinPath(realTarget, r)) || workAllowed.some((r) => withinPath(realTarget, r))) {
                    return false;
                }
                return true;
            }
        }
        return false;
    }
    canReadPath(agent, candidate) {
        const resolved = resolveInputPath(candidate, this.options.cwd(agent));
        const real = this.safeRealpath(resolved);
        if (!real)
            return '目标路径不存在或无法访问。';
        const attached = this.options.attachments(agent)
            .map((p) => this.safeRealpath(p))
            .filter((p) => !!p);
        if (attached.some((p) => samePath(p, real)))
            return undefined;
        const allowedRoots = [
            this.artifactsDir,
            ...this.options.readRoots(),
            ...this.options.workRoots(),
        ]
            .map((r) => this.safeRealpath(r))
            .filter((r) => !!r);
        if (!allowedRoots.some((r) => withinPath(real, r))) {
            return '普通任务不能读取允许范围之外的宿主文件。';
        }
        if (this.isSensitiveInsideProtected(real)) {
            return '不能读取插件私有数据或宿主凭据目录。';
        }
        return undefined;
    }
    canWritePath(agent, candidate) {
        const resolved = resolveInputPath(candidate, this.options.cwd(agent));
        const artifacts = this.artifactsDir;
        if (!withinPath(resolved, artifacts)) {
            return `普通任务创建或编辑作品只能写入 ${artifacts}。`;
        }
        const existingParent = this.nearestExistingAncestor(resolved);
        const realParent = existingParent ? this.safeRealpath(existingParent) : undefined;
        const realArtifacts = this.safeRealpath(artifacts) ?? resolve(artifacts);
        if (realParent && !withinPath(realParent, realArtifacts)) {
            return '目标路径指向作品目录之外，拒绝写入。';
        }
        return undefined;
    }
    nearestExistingAncestor(target) {
        let cursor = resolve(target);
        for (let i = 0; i < 64; i++) {
            if (this.safeRealpath(cursor))
                return cursor;
            const parent = dirname(cursor);
            if (parent === cursor)
                break;
            cursor = parent;
        }
        return undefined;
    }
    denial(agent, name, args) {
        const input = (args && typeof args === 'object' ? args : {});
        if (name === 'read') {
            const target = input.file_path ?? input.path;
            if (typeof target !== 'string' || !target)
                return '请提供有效的文件路径。';
            return this.canReadPath(agent, target);
        }
        if (name === 'write' || name === 'edit') {
            const target = input.file_path ?? input.path;
            if (typeof target !== 'string' || !target)
                return '请提供有效的作品文件路径。';
            return this.canWritePath(agent, target);
        }
        if (name === 'glob' || name === 'grep') {
            const dir = typeof input.path === 'string' && input.path ? input.path : this.options.cwd(agent);
            return this.canReadPath(agent, dir);
        }
        if (name === 'working_directory') {
            const cd = input.cd ?? input.path;
            if (typeof cd === 'string' && cd) {
                return this.canReadPath(agent, cd);
            }
            return undefined;
        }
        return undefined;
    }
    async execute(agent, name, args, signal) {
        signal.throwIfAborted();
        const denial = this.denial(agent, name, args);
        if (denial)
            throw new Error(denial);
        const input = (args && typeof args === 'object' ? args : {});
        const cwd = this.options.cwd(agent);
        if (name === 'working_directory') {
            const cd = input.cd ?? input.path;
            if (typeof cd === 'string' && cd) {
                const target = resolveInputPath(cd, cwd);
                return await this.options.setCwd(agent, target, signal);
            }
            return { cwd };
        }
        if (name === 'read') {
            const target = resolveInputPath(String(input.file_path ?? input.path), cwd);
            const real = await realpath(target);
            const info = await stat(real);
            if (!info.isFile())
                throw new Error('目标不是普通文件');
            if (info.size > MAX_READ_BYTES)
                throw new Error('文本文件超过 1 MiB 读取上限');
            const raw = await readFile(real, 'utf8');
            const lines = raw.split(/\r?\n/u);
            const offset = typeof input.offset === 'number' && input.offset >= 1 ? Math.floor(input.offset) : 1;
            const limit = typeof input.limit === 'number' && input.limit >= 1 ? Math.min(800, Math.floor(input.limit)) : 400;
            const slice = lines.slice(offset - 1, offset - 1 + limit);
            return {
                path: real,
                totalLines: lines.length,
                startLine: offset,
                endLine: offset + slice.length - 1,
                content: slice.map((line, i) => `${offset + i}: ${line}`).join('\n'),
            };
        }
        if (name === 'write') {
            await mkdir(this.artifactsDir, { recursive: true });
            const target = resolveInputPath(String(input.file_path ?? input.path), cwd);
            const content = String(input.content ?? '');
            if (Buffer.byteLength(content, 'utf8') > MAX_WRITE_BYTES)
                throw new Error('作品单文件不能超过 256 KiB');
            await mkdir(dirname(target), { recursive: true });
            await writeFile(target, content, { encoding: 'utf8', signal });
            return { path: target, bytes: Buffer.byteLength(content, 'utf8') };
        }
        if (name === 'edit') {
            const target = resolveInputPath(String(input.file_path ?? input.path), cwd);
            const oldText = String(input.old_string ?? input.target ?? '');
            const newText = String(input.new_string ?? input.replacement ?? '');
            const current = await readFile(target, 'utf8');
            if (!oldText || !current.includes(oldText))
                throw new Error('未在文件中找到待替换文本');
            const updated = current.replaceAll(oldText, newText);
            if (Buffer.byteLength(updated, 'utf8') > MAX_WRITE_BYTES)
                throw new Error('编辑后文件超过 256 KiB 上限');
            await writeFile(target, updated, { encoding: 'utf8', signal });
            return { path: target, bytes: Buffer.byteLength(updated, 'utf8') };
        }
        if (name === 'glob') {
            const root = await realpath(resolveInputPath(typeof input.path === 'string' && input.path ? input.path : cwd, cwd));
            const pattern = String(input.pattern ?? '**/*');
            const regex = globToRegex(pattern);
            const matches = [];
            await this.walkFiles(root, root, (rel, abs) => {
                if (matches.length >= MAX_SEARCH_ITEMS)
                    return false;
                if (regex.test(rel.replaceAll('\\', '/')))
                    matches.push(abs);
                return true;
            }, signal);
            return { root, matches, truncated: matches.length >= MAX_SEARCH_ITEMS };
        }
        if (name === 'grep') {
            const root = await realpath(resolveInputPath(typeof input.path === 'string' && input.path ? input.path : cwd, cwd));
            const patternText = String(input.pattern ?? input.query ?? '');
            if (!patternText)
                throw new Error('缺少搜索关键字');
            const flags = patternText.startsWith('(?i)') ? 'iu' : 'u';
            const body = patternText.startsWith('(?i)') ? patternText.slice(4) : patternText;
            const regex = new RegExp(body, flags);
            const hits = [];
            let totalBytes = 0;
            const rootInfo = await stat(root);
            const scanFile = async (abs) => {
                if (hits.length >= MAX_SEARCH_ITEMS || totalBytes >= MAX_SEARCH_BYTES)
                    return;
                const fInfo = await stat(abs).catch(() => undefined);
                if (!fInfo?.isFile() || fInfo.size > MAX_READ_BYTES)
                    return;
                const stream = createReadStream(abs, { encoding: 'utf8' });
                let buf = '';
                for await (const chunk of stream) {
                    signal.throwIfAborted();
                    buf += chunk;
                }
                const lines = buf.split(/\r?\n/u);
                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i];
                    if (regex.test(line)) {
                        const entry = { file: abs, line: i + 1, text: line.slice(0, 300) };
                        totalBytes += Buffer.byteLength(entry.text, 'utf8');
                        hits.push(entry);
                        if (hits.length >= MAX_SEARCH_ITEMS || totalBytes >= MAX_SEARCH_BYTES)
                            break;
                    }
                }
            };
            if (rootInfo.isFile()) {
                await scanFile(root);
            }
            else {
                const candidates = [];
                await this.walkFiles(root, root, (_rel, abs) => {
                    candidates.push(abs);
                    return candidates.length < 1000;
                }, signal);
                for (const file of candidates) {
                    if (hits.length >= MAX_SEARCH_ITEMS || totalBytes >= MAX_SEARCH_BYTES)
                        break;
                    await scanFile(file);
                }
            }
            return { root, hits, truncated: hits.length >= MAX_SEARCH_ITEMS || totalBytes >= MAX_SEARCH_BYTES };
        }
        throw new Error(`不支持的文件操作: ${name}`);
    }
    async walkFiles(base, dir, onFile, signal) {
        signal.throwIfAborted();
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
            signal.throwIfAborted();
            if (entry.name === 'node_modules' || entry.name === '.git' || entry.isSymbolicLink())
                continue;
            const abs = join(dir, entry.name);
            if (this.isSensitiveInsideProtected(abs))
                continue;
            if (entry.isDirectory()) {
                const cont = await this.walkFiles(base, abs, onFile, signal);
                if (!cont)
                    return false;
            }
            else if (entry.isFile()) {
                const cont = onFile(relative(base, abs), abs);
                if (!cont)
                    return false;
            }
        }
        return true;
    }
}
//# sourceMappingURL=task-files.js.map
import { chmodSync, closeSync, existsSync, fchmodSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '@deepseek-ai/dsh-config-editor';
import { isMap, isScalar, isSeq, parseDocument, YAMLMap } from 'yaml';
import { getProfileDir, PLUGIN_PACKAGE_NAME } from "../shared/utils.js";
const ENTRY_ID = 'im-qqbot';
const WRITE_ATTEMPTS = 3;
const PARSE_OPTIONS = {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value) => value }],
};
class PatchFormatError extends Error {
}
function getConfigEditor(ctx) {
    try {
        return ctx.get('configEditor');
    }
    catch {
        return undefined;
    }
}
function findSelfEntry(editor) {
    return editor.entries().find((entry) => {
        const id = entry;
        return (id.id === ENTRY_ID ||
            id.name === PLUGIN_PACKAGE_NAME ||
            id.id === PLUGIN_PACKAGE_NAME ||
            id.options?.id === ENTRY_ID ||
            id.options?.id === PLUGIN_PACKAGE_NAME ||
            String(id.id || '').includes(PLUGIN_PACKAGE_NAME));
    });
}
function writePrivateFile(path, content) {
    const fd = openSync(path, 'w', 0o600);
    try {
        try {
            fchmodSync(fd, 0o600);
        }
        catch {
            // Windows does not enforce POSIX mode bits
        }
        writeFileSync(fd, content, 'utf8');
    }
    finally {
        closeSync(fd);
    }
}
function parseProfilePatch(content) {
    const doc = parseDocument(content, PARSE_OPTIONS);
    if (doc.contents === null) {
        return parseDocument('[]', PARSE_OPTIONS);
    }
    if (!isSeq(doc.contents)) {
        throw new PatchFormatError('顶层必须是 YAML 数组（条目列表）');
    }
    return doc;
}
function collectEntryIds(doc) {
    const seq = doc.contents;
    if (!isSeq(seq))
        return [];
    const ids = [];
    for (const item of seq.items) {
        if (isMap(item)) {
            const idNode = item.get('id', true);
            if (isScalar(idNode)) {
                if (String(idNode.value) === ENTRY_ID)
                    continue;
                ids.push(`id:${String(idNode.value)}`);
                continue;
            }
        }
        ids.push(`row:${ids.length}`);
    }
    return ids;
}
function findEntryConfig(doc) {
    const seq = doc.contents;
    if (!isSeq(seq))
        return undefined;
    for (const item of seq.items) {
        if (!isMap(item))
            continue;
        const idNode = item.get('id', true);
        if (!isScalar(idNode) || String(idNode.value) !== ENTRY_ID)
            continue;
        const configNode = item.get('config', true);
        if (configNode === undefined) {
            const fresh = doc.createNode({});
            item.set('config', fresh);
            return fresh;
        }
        if (!isMap(configNode)) {
            throw new PatchFormatError('im-qqbot 条目的 config 不是映射');
        }
        if (configNode.anchor) {
            throw new PatchFormatError('im-qqbot 的 config 被锚点共享');
        }
        return configNode;
    }
    return undefined;
}
function applyEdit(doc, edit) {
    const existing = findEntryConfig(doc);
    const config = existing ?? doc.createNode({});
    const attached = existing !== undefined;
    const appendEntry = () => {
        const seq = doc.contents;
        seq.flow = false;
        const entry = new YAMLMap();
        entry.set('id', ENTRY_ID);
        entry.set('name', PLUGIN_PACKAGE_NAME);
        entry.set('config', config);
        seq.add(entry);
    };
    const before = doc.toString({ lineWidth: 0 });
    edit({ config, attached, appendEntry });
    return doc.toString({ lineWidth: 0 }) !== before;
}
function editProfilePatch(dir, edit, options, verify, logger) {
    const patchPath = resolve(dir, 'cordis.patch.yml');
    mkdirSync(dir, { recursive: true });
    for (let attempt = 1;; attempt++) {
        const before = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : '';
        const doc = parseProfilePatch(before);
        const otherIdsBefore = collectEntryIds(doc);
        const changed = applyEdit(doc, edit);
        if (!changed && !options.force) {
            try {
                chmodSync(patchPath, 0o600);
            }
            catch {
                // Ignore on Windows
            }
            return true;
        }
        const next = doc.toString({ lineWidth: 0 });
        const current = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : '';
        if (current !== before) {
            if (attempt < WRITE_ATTEMPTS)
                continue;
            logger?.warn('cordis.patch.yml 在写入窗口内被外部修改，放弃本次写入');
            return false;
        }
        const tmpPath = `${patchPath}.feiyu.tmp`;
        try {
            writePrivateFile(tmpPath, next);
            renameSync(tmpPath, patchPath);
        }
        catch (err) {
            try {
                unlinkSync(tmpPath);
            }
            catch {
                // Ignore
            }
            throw err;
        }
        try {
            const writtenDoc = parseProfilePatch(readFileSync(patchPath, 'utf8'));
            if (collectEntryIds(writtenDoc).join('\n') !== otherIdsBefore.join('\n')) {
                throw new Error('写入后其他条目集合发生变化');
            }
            if (!verify(findEntryConfig(writtenDoc))) {
                throw new Error('写入后 im-qqbot 条目校验失败');
            }
        }
        catch (err) {
            logger?.warn(`写入校验失败，回滚 cordis.patch.yml: ${err instanceof Error ? err.message : String(err)}`);
            const rollback = `${patchPath}.feiyu.rollback`;
            try {
                writePrivateFile(rollback, before);
                renameSync(rollback, patchPath);
            }
            catch {
                try {
                    unlinkSync(rollback);
                }
                catch {
                    // Ignore
                }
            }
            return false;
        }
        return true;
    }
}
export function readProfileEntryConfig(profileDir) {
    const patchPath = resolve(profileDir, 'cordis.patch.yml');
    if (!existsSync(patchPath))
        return undefined;
    const doc = parseProfilePatch(readFileSync(patchPath, 'utf8'));
    const cfg = findEntryConfig(doc);
    return cfg ? cfg.toJSON() : undefined;
}
export function findProfileEntryValue(profileDir, entryId) {
    const patchPath = resolve(profileDir, 'cordis.patch.yml');
    if (!existsSync(patchPath))
        return undefined;
    try {
        const doc = parseProfilePatch(readFileSync(patchPath, 'utf8'));
        const seq = doc.contents;
        if (!isSeq(seq))
            return undefined;
        for (const item of seq.items) {
            if (!isMap(item))
                continue;
            const idNode = item.get('id', true);
            if (isScalar(idNode) && String(idNode.value) === entryId) {
                const cfg = item.get('config', true);
                if (isMap(cfg))
                    return cfg.toJSON();
            }
        }
    }
    catch {
        return undefined;
    }
    return undefined;
}
export async function updatePluginConfig(ctx, patch, options) {
    const sanitizedEntries = Object.entries(patch).filter(([k, v]) => k !== 'appId' && k !== 'appSecret' && k !== 'hasAppSecret' && v !== undefined);
    const profileDir = options?.profileDir ?? getProfileDir();
    if (profileDir) {
        try {
            return editProfilePatch(profileDir, ({ config, attached, appendEntry }) => {
                for (const [key, value] of sanitizedEntries) {
                    config.set(key, value);
                }
                if (!attached)
                    appendEntry();
                return true;
            }, {}, (config) => config !== undefined, options?.logger);
        }
        catch (err) {
            options?.logger?.warn(`[persist] 写入 cordis.patch.yml 失败: ${err instanceof Error ? err.message : String(err)}`);
            if (err instanceof PatchFormatError)
                return false;
        }
    }
    const editor = getConfigEditor(ctx);
    if (!editor)
        return false;
    const entry = findSelfEntry(editor);
    if (!entry)
        return false;
    const safePatch = Object.fromEntries(sanitizedEntries);
    await editor.edit(entry, (current) => ({
        ...current,
        ...safePatch,
    }));
    return true;
}
export async function persistQqCredentials(ctx, appId, appSecret, options) {
    const cleanId = appId.trim();
    const cleanSecret = appSecret.trim();
    const profileDir = options?.profileDir ?? getProfileDir();
    if (profileDir) {
        try {
            if (!cleanId && !cleanSecret) {
                return editProfilePatch(profileDir, ({ config }) => {
                    if (config.has('appId'))
                        config.delete('appId');
                    if (config.has('appSecret'))
                        config.delete('appSecret');
                    return true;
                }, { force: true }, (config) => config === undefined ||
                    (config.get('appId') === undefined && config.get('appSecret') === undefined), options?.logger);
            }
            return editProfilePatch(profileDir, ({ config, attached, appendEntry }) => {
                config.set('appId', cleanId);
                config.set('appSecret', cleanSecret);
                if (options?.userOpenid) {
                    const access = config.get('access', true);
                    if (isMap(access)) {
                        const mode = access.get('c2cMode');
                        if (mode === 'disabled' || mode === undefined) {
                            access.set('c2cMode', 'open');
                        }
                        else if (mode === 'allowlist') {
                            const allow = access.get('c2cAllow', true);
                            const list = isSeq(allow) ? allow.toJSON() : [];
                            if (!list.includes(options.userOpenid)) {
                                access.set('c2cAllow', [...list, options.userOpenid]);
                            }
                        }
                    }
                    else {
                        config.set('access', { c2cMode: 'open', c2cAllow: [], groupMode: 'open', groupAllow: [] });
                    }
                }
                if (!attached)
                    appendEntry();
                return true;
            }, {}, (config) => config !== undefined && config.get('appId') === cleanId && config.get('appSecret') === cleanSecret, options?.logger);
        }
        catch (err) {
            options?.logger?.warn(`[persist] 保存 QQ 凭据到 cordis.patch.yml 失败: ${err instanceof Error ? err.message : String(err)}`);
            if (err instanceof PatchFormatError)
                return false;
        }
    }
    const editor = getConfigEditor(ctx);
    if (!editor)
        return false;
    const entry = findSelfEntry(editor);
    if (!entry)
        return false;
    await editor.edit(entry, (current) => ({
        ...current,
        appId: cleanId,
        appSecret: cleanSecret,
    }));
    return true;
}
//# sourceMappingURL=persist.js.map
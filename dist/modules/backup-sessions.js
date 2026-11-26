import { readdir, readFile, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { resolveDshHome, withinPath } from "../shared/utils.js";
export function resolveSessionsRoot() {
    return resolve(resolveDshHome(), 'sessions');
}
export async function collectSessionFiles(sessionIds) {
    const root = resolveSessionsRoot();
    const out = [];
    if (!sessionIds.size)
        return out;
    async function walk(dir) {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = join(dir, entry.name);
            if (entry.isDirectory()) {
                await walk(full);
            }
            else if (entry.isFile()) {
                const matchesId = [...sessionIds].some((id) => entry.name.includes(id));
                if (!matchesId)
                    continue;
                const info = await stat(full).catch(() => undefined);
                if (!info || info.size > 16 * 1024 * 1024)
                    continue;
                const rel = relative(root, full).replaceAll('\\', '/');
                out.push({
                    archivePath: `sessions/${rel}`,
                    data: new Uint8Array(await readFile(full)),
                });
            }
        }
    }
    await walk(root);
    return out;
}
export async function restoreSessionFiles(entries) {
    const root = resolveSessionsRoot();
    await mkdir(root, { recursive: true });
    let count = 0;
    for (const entry of entries) {
        if (!entry.archivePath.startsWith('sessions/'))
            continue;
        const rel = entry.archivePath.slice('sessions/'.length);
        const dest = resolve(root, rel);
        if (!withinPath(dest, root))
            continue;
        await mkdir(resolve(dest, '..'), { recursive: true });
        await writeFile(dest, entry.data);
        count += 1;
    }
    return count;
}
export async function removeSessionFiles(sessionIds) {
    const validIds = [...sessionIds].filter((id) => typeof id === 'string' && id.trim().length >= 12);
    if (!validIds.length)
        return 0;
    const root = resolveSessionsRoot();
    let removed = 0;
    async function walk(dir) {
        let entries;
        try {
            entries = await readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            const full = resolve(dir, entry.name);
            if (!withinPath(full, root))
                continue;
            if (entry.isDirectory()) {
                await walk(full);
            }
            else if (entry.isFile() && validIds.some((id) => entry.name.includes(id))) {
                try {
                    await rm(full, { force: true });
                    removed += 1;
                }
                catch {
                    // Ignore locked or missing session file
                }
            }
        }
    }
    await walk(root);
    return removed;
}
//# sourceMappingURL=backup-sessions.js.map
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { resolveDshHome, resolveEnv, samePath } from "../shared/utils.js";
export function resolveScheduleStorageFile() {
    return resolve(resolveDshHome(), 'storage', 'schedule.json');
}
export async function exportHostScheduleFile(tmpDest) {
    const src = resolveScheduleStorageFile();
    try {
        const info = await stat(src);
        if (!info.isFile())
            return false;
        await mkdir(dirname(tmpDest), { recursive: true });
        await copyFile(src, tmpDest);
        return true;
    }
    catch {
        return false;
    }
}
export async function stageStagedScheduleRestore(bytes, dataDir) {
    const stagePath = join(dataDir, 'backup-staged-schedule.json');
    await mkdir(dataDir, { recursive: true });
    await writeFile(stagePath, bytes);
    return stagePath;
}
export async function applyStagedScheduleRestoreIfAny(dataDir) {
    const root = resolve(dataDir || join(resolveDshHome(), 'zeta'));
    const stagePath = join(root, 'backup-staged-schedule.json');
    try {
        const info = await stat(stagePath);
        if (!info.isFile())
            return false;
        const content = await readFile(stagePath, 'utf8');
        const target = resolveScheduleStorageFile();
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, content, 'utf8');
        await writeFile(stagePath, '', 'utf8').catch(() => { });
        return true;
    }
    catch {
        return false;
    }
}
export function resolveHostConfigPaths() {
    const envPatch = resolveEnv(process.env.DSH_CONFIG_PATH ?? '', 'DSH_CONFIG_PATH');
    const home = resolveDshHome();
    const candidates = [
        envPatch,
        join(home, 'cordis.patch.yml'),
        join(home, 'cordis.yml'),
    ].filter((p) => Boolean(p && isAbsolute(p)));
    const unique = [];
    for (const p of candidates) {
        if (!unique.some((u) => samePath(u, p)))
            unique.push(p);
    }
    return unique;
}
//# sourceMappingURL=backup-config.js.map
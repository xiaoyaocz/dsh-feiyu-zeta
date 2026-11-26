import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
export const PLUGIN_ROOT = resolve(__dirname, '../..');
export const PLUGIN_PACKAGE_NAME = 'dsh-feiyu-zeta';
export const PLUGIN_VERSION = readPluginVersion();
function readPluginVersion() {
    try {
        const pkg = JSON.parse(readFileSync(resolve(PLUGIN_ROOT, 'package.json'), 'utf8'));
        return pkg.version ?? '1.0.1';
    }
    catch {
        return '1.0.1';
    }
}
export function buildUserAgent() {
    return `${PLUGIN_PACKAGE_NAME}/${PLUGIN_VERSION} (Node/${process.versions.node}; ${os.platform()})`;
}
export function resolveDshHome() {
    const fromEnv = process.env.DSH_HOME?.trim();
    if (fromEnv) {
        if (fromEnv === '~')
            return os.homedir();
        if (fromEnv.startsWith('~/') || fromEnv.startsWith('~\\'))
            return resolve(join(os.homedir(), fromEnv.slice(2)));
        return resolve(fromEnv);
    }
    return resolve(join(os.homedir(), '.dsh'));
}
export function getProfileDir(baseDir = PLUGIN_ROOT) {
    const byPatch = findProfileAncestor(baseDir, (dir) => existsSync(resolve(dir, 'cordis.patch.yml')) ? dir : null);
    if (byPatch !== null)
        return byPatch;
    const byWorkspace = findProfileAncestor(baseDir, (dir) => existsSync(resolve(dir, 'pnpm-workspace.yaml')) ? dir : null);
    if (byWorkspace !== null)
        return byWorkspace;
    let dir = baseDir;
    for (let i = 0; i < 32; i++) {
        if (basename(dir) === 'node_modules')
            return dirname(dir);
        const parent = dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return findProfileBySymlink(baseDir);
}
function currentProfileName() {
    if (process.versions.electron !== undefined)
        return 'desktop';
    const argv = process.argv.slice(2);
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i] ?? '';
        if (arg === '--profile') {
            const next = argv[i + 1];
            if (next !== undefined && !next.startsWith('-'))
                return next;
        }
        else if (arg.startsWith('--profile=')) {
            return arg.slice('--profile='.length);
        }
    }
    return undefined;
}
function findProfileBySymlink(baseDir) {
    const profilesRoot = resolve(resolveDshHome(), 'profiles');
    if (!existsSync(profilesRoot))
        return null;
    let realBase;
    try {
        realBase = realpathSync(baseDir);
    }
    catch {
        return null;
    }
    const match = (name) => {
        const linked = resolve(profilesRoot, name, 'node_modules', PLUGIN_PACKAGE_NAME);
        try {
            return realpathSync(linked) === realBase ? resolve(profilesRoot, name) : null;
        }
        catch {
            return null;
        }
    };
    const current = currentProfileName();
    if (current !== undefined) {
        const exact = match(current);
        if (exact !== null)
            return exact;
    }
    try {
        for (const name of readdirSync(profilesRoot)) {
            const hit = match(name);
            if (hit !== null)
                return hit;
        }
    }
    catch {
        return null;
    }
    return null;
}
function findProfileAncestor(baseDir, probe) {
    let crossedNodeModules = false;
    let dir = baseDir;
    for (let i = 0; i < 32; i++) {
        if (basename(dir) === 'node_modules')
            crossedNodeModules = true;
        if (crossedNodeModules) {
            const hit = probe(dir);
            if (hit !== null)
                return hit;
        }
        const parent = dirname(dir);
        if (parent === dir)
            break;
        dir = parent;
    }
    return null;
}
export function resolveEnv(configValue, envKey) {
    if (configValue && configValue !== '__FROM_ENV__' && !configValue.startsWith('process.env')) {
        return configValue;
    }
    return process.env[envKey] ?? '';
}
export function samePath(left, right) {
    const a = resolve(left);
    const b = resolve(right);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}
export function withinPath(file, root) {
    const a = resolve(file);
    const b = resolve(root);
    const rel = process.platform === 'win32'
        ? relative(b.toLowerCase(), a.toLowerCase())
        : relative(b, a);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}
export function formatRelativeTime(ts) {
    if (!ts)
        return '—';
    const diff = Math.max(0, Date.now() - ts);
    if (diff < 60_000)
        return `${Math.floor(diff / 1000)}s 前`;
    if (diff < 3_600_000)
        return `${Math.floor(diff / 60_000)}m 前`;
    if (diff < 86_400_000)
        return `${Math.floor(diff / 3_600_000)}h 前`;
    return `${Math.floor(diff / 86_400_000)}d 前`;
}
export function formatLocalTime(now = Date.now(), timeZone = 'Asia/Shanghai') {
    try {
        return new Intl.DateTimeFormat('zh-CN', {
            timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).format(new Date(now));
    }
    catch {
        return new Date(now).toISOString();
    }
}
//# sourceMappingURL=utils.js.map
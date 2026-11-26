export declare const PLUGIN_ROOT: string;
export declare const PLUGIN_PACKAGE_NAME = "dsh-feiyu-zeta";
export declare const PLUGIN_VERSION: string;
export declare function buildUserAgent(): string;
export declare function resolveDshHome(): string;
export declare function getProfileDir(baseDir?: string): string | null;
export declare function resolveEnv(configValue: string, envKey: string): string;
export declare function samePath(left: string, right: string): boolean;
export declare function withinPath(file: string, root: string): boolean;
export declare function formatRelativeTime(ts?: number): string;
export declare function formatLocalTime(now?: number, timeZone?: string): string;
//# sourceMappingURL=utils.d.ts.map
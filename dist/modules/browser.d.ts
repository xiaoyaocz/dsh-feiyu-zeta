import type { CompanionRuntime } from '../core/runtime.ts';
export interface BrowserRunResult {
    url: string;
    mode: 'markdown' | 'content' | 'screenshot';
    markdown?: string;
    content?: string;
    screenshotPath?: string;
}
export declare function runCloudflareBrowser(options: {
    accountId: string;
    apiToken: string;
    url: string;
    mode: 'markdown' | 'content' | 'screenshot';
    screenshotDir: string;
    waitMs?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
}): Promise<BrowserRunResult>;
export declare function registerBrowserTools(runtime: CompanionRuntime): void;
//# sourceMappingURL=browser.d.ts.map
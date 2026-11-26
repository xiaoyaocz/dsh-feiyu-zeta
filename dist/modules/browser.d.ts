import type { CompanionRuntime } from '../core/runtime.ts';
export type BrowserBackend = 'cloudflare' | 'playwright' | 'http-fetch';
export interface BrowserRunResult {
    url: string;
    mode: 'markdown' | 'content' | 'screenshot';
    backend?: BrowserBackend;
    warning?: string;
    markdown?: string;
    content?: string;
    screenshotPath?: string;
}
export declare function validateBrowseUrl(rawUrl: string): string;
export declare function htmlToReadableMarkdown(html: string): string;
export declare function fetchPageFallback(options: {
    url: string;
    mode: 'markdown' | 'content';
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    maxBytes?: number;
}): Promise<BrowserRunResult>;
export declare function runLocalPlaywrightBrowser(options: {
    url: string;
    mode: 'markdown' | 'content' | 'screenshot';
    screenshotDir: string;
    waitMs?: number;
    signal?: AbortSignal;
    executablePath?: string;
}): Promise<BrowserRunResult | undefined>;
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
export declare function executeBrowserRun(options: {
    accountId?: string;
    apiToken?: string;
    url: string;
    mode: 'markdown' | 'content' | 'screenshot';
    screenshotDir: string;
    waitMs?: number;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
    localBrowserImpl?: typeof runLocalPlaywrightBrowser;
}): Promise<BrowserRunResult>;
export declare function registerBrowserTools(runtime: CompanionRuntime): void;
//# sourceMappingURL=browser.d.ts.map
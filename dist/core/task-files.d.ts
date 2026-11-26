export interface TaskFilesOptions {
    dataDir: string;
    workRoots: () => string[];
    readRoots: () => string[];
    protectedRoots: () => string[];
    attachments: (agent: unknown) => string[];
    cwd: (agent: unknown) => string;
    setCwd: (agent: unknown, path: string, signal: AbortSignal) => Promise<unknown> | unknown;
}
export declare class TaskFiles {
    private readonly options;
    readonly guidance = "\u666E\u901A\u6587\u4EF6\u8BFB\u53D6\u9650\u4E8E\u672C\u804A\u5929\u9644\u4EF6\u3001\u516C\u5171\u7D20\u6750\u53CA\u5DE5\u4F5C\u76EE\u5F55\uFF0C\u4F5C\u54C1\u8BF7\u5199\u5165\u4E13\u5C5E\u4F5C\u54C1\u76EE\u5F55\u3002";
    constructor(options: TaskFilesOptions);
    get artifactsDir(): string;
    handles(name: string): boolean;
    private safeRealpath;
    private isSensitiveInsideProtected;
    private canReadPath;
    private canWritePath;
    private nearestExistingAncestor;
    denial(agent: unknown, name: string, args: unknown): string | undefined;
    execute(agent: unknown, name: string, args: unknown, signal: AbortSignal): Promise<unknown>;
    private walkFiles;
}
//# sourceMappingURL=task-files.d.ts.map
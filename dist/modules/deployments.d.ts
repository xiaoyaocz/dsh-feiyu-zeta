import type { CompanionRuntime } from '../core/runtime.ts';
export interface DeploymentRecord {
    id: string;
    title: string;
    url: string;
    scriptName?: string;
    createdAt: number;
    expiresAt: number;
}
export declare class DeploymentManager {
    private readonly dataDir;
    private readonly storePath;
    private records;
    constructor(dataDir: string);
    init(): Promise<void>;
    list(): DeploymentRecord[];
    private save;
    deployPage(options: {
        accountId: string;
        apiToken: string;
        subdomain: string;
        prefix: string;
        title: string;
        html: string;
        ttlMinutes: number;
        signal?: AbortSignal;
        fetchImpl?: typeof fetch;
    }): Promise<DeploymentRecord>;
    deleteDeployment(options: {
        id: string;
        accountId: string;
        apiToken?: string;
        fetchImpl?: typeof fetch;
    }): Promise<boolean>;
    purgeExpired(accountId: string, apiToken?: string): Promise<number>;
    clearLocal(): Promise<void>;
}
export declare function registerDeploymentTools(runtime: CompanionRuntime, manager: DeploymentManager): void;
//# sourceMappingURL=deployments.d.ts.map
export interface DelegationLease {
    handle: string;
    signal: AbortSignal;
}
export interface DelegationOptions {
    getAgent: (id: string) => unknown;
    isOwnedBy: (id: string, parent: unknown) => boolean;
    leaseFor: (root: unknown) => DelegationLease | undefined;
    isProtectedRoot: (id: string) => boolean;
    isCurrent: (root: unknown, handle: string) => boolean;
    onAdopt: (child: unknown) => void;
    drainChildren?: (parent: unknown, ids: readonly string[]) => Promise<void>;
    cwdDenial?: (root: unknown, cwd: string) => string | undefined;
}
export declare class DelegationRegistry {
    private readonly options;
    private readonly children;
    private readonly byRoot;
    constructor(options: DelegationOptions);
    has(agent: unknown): boolean;
    owner(agent: unknown): unknown | undefined;
    signal(agent: unknown): AbortSignal | undefined;
    created(child: unknown): void;
    private bindChild;
    disposed(child: unknown): void;
    denial(agent: unknown, name: string, args: unknown, _signal?: AbortSignal): string | undefined;
    run<T>(agent: unknown, _name: string, _args: unknown, fn: () => Promise<T>, signal?: AbortSignal): Promise<T>;
    filterList(parent: unknown, result: unknown): unknown;
    revoke(root: unknown, handle?: string): Promise<void>;
}
//# sourceMappingURL=delegation.d.ts.map
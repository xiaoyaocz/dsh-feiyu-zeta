import { type OrdinaryToolCapability } from './tool-capabilities.ts';
export interface RequestSource {
    senderId: string;
    messageId: string;
    text: string;
}
export interface RequestAuthority {
    appId: string;
    sources: readonly RequestSource[];
    administrator: boolean;
    senderId?: string;
}
export declare function requestAuthority(appId: string, sources: readonly RequestSource[], administrators: readonly string[]): RequestAuthority;
export interface SplitRequestBatchesOptions {
    mergeMixed?: boolean;
}
/** Keep ordinary group messages batched while optionally merging mixed admin/member bursts or isolating each administrator. */
export declare function splitRequestBatches<T>(items: readonly T[], senderFor: (item: T) => string, isAdministrator: (senderId: string) => boolean, options?: SplitRequestBatchesOptions): T[][];
export declare function toolDenial(name: string, authority: RequestAuthority | undefined, groupSkipped?: boolean, actor?: 'qq' | 'life', reviewedCapability?: OrdinaryToolCapability, options?: {
    lifeFullAccess?: boolean;
}): string | undefined;
//# sourceMappingURL=permissions.d.ts.map
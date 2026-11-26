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
/** Keep ordinary group messages batched while isolating each administrator into their own sequential batch. */
export declare function splitRequestBatches<T>(items: readonly T[], senderFor: (item: T) => string, isAdministrator: (senderId: string) => boolean): T[][];
export declare function toolDenial(name: string, authority: RequestAuthority | undefined, groupSkipped?: boolean, actor?: 'qq' | 'life', reviewedCapability?: OrdinaryToolCapability): string | undefined;
//# sourceMappingURL=permissions.d.ts.map
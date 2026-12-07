import type { Context } from '@deepseek-ai/cordis';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { AccessControlConfig, ImQQBotConfig } from '../config.ts';
import type { MemoryDistiller } from '../memory/distiller.ts';
import type { MemoryEngine } from '../memory/engine.ts';
import type { ChatScope, ConversationBinding, ConversationRecord, ModuleHost } from '../types.ts';
import { DelegationRegistry } from './delegation.ts';
import { type RequestAuthority, type RequestSource } from './permissions.ts';
import type { SessionManager } from './session-manager.ts';
import type { DshAgent, SessionRecord } from './session-types.ts';
import { CompanionState } from './state.ts';
import { TaskFiles } from './task-files.ts';
import { type OrdinaryToolCapability, type OrdinaryToolCheck } from './tool-capabilities.ts';
export interface MediaSenderLike {
    sendImage(target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, source: {
        localPath?: string;
    }): Promise<{
        upload: {
            file_uuid: string;
        };
        message?: {
            id?: string;
        };
    }>;
    sendVideo(target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, source: {
        localPath?: string;
    }): Promise<{
        upload: {
            file_uuid: string;
        };
        message?: {
            id?: string;
        };
    }>;
    sendVoice(target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, source: {
        localPath?: string;
    }): Promise<{
        upload: {
            file_uuid: string;
        };
        message?: {
            id?: string;
        };
    }>;
    sendFile(target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, source: {
        localPath?: string;
    }, opts?: {
        fileName?: string;
    }): Promise<{
        upload: {
            file_uuid: string;
        };
        message?: {
            id?: string;
        };
    }>;
}
export interface QQBotSenderLike {
    sendMarkdown(target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, content: string): Promise<unknown>;
}
interface GatewayHandle {
    manager: SessionManager;
    sender: QQBotSenderLike;
    mediaSender: MediaSenderLike;
    sendMediaFile: (target: {
        scope: ChatScope;
        targetId: string;
        msgId?: string;
    }, path: string, signal?: AbortSignal) => Promise<{
        outcome: 'sent' | 'missing' | 'failed';
        fileUuid?: string;
        messageId?: string;
        error?: string;
    }>;
    mediaRoot: string;
    onProactiveSent?: (scope: ChatScope, peerId: string, text: string, proactiveId: string) => void;
    onCurrentChatToolSent?: (scope: ChatScope, peerId: string, text: string, msgId?: string) => void;
}
export interface ActiveTurnMeta {
    conversationLabel: string;
    speakerPersonIds: string[];
    queryText: string;
    recentAttachmentPaths: string[];
    sessionMessageCount?: number;
}
export interface ParsedContactTarget {
    scope: ChatScope;
    peerId: string;
    mentionOpenId?: string;
    conversationTarget: string;
    canonicalTarget: string;
}
export interface ContactCandidate {
    target: string;
    kind: 'c2c' | 'group' | 'group_mention';
    scope: ChatScope;
    peerId: string;
    memberOpenId?: string;
    personId?: string;
    label: string;
    groupLabel?: string;
    active: boolean;
    lastSeenAt: number;
    lifeAllowed: boolean;
    explicitlyBlocked: boolean;
    explicitlyAllowed: boolean;
}
export declare function parseContactTarget(target: string): ParsedContactTarget;
type CredentialProvider = 'mimo' | 'minimax' | 'cloudflare' | 'apimart';
export declare function dayInZone(timeZone: string, now?: Date): string;
export declare function quietNow(start: number, end: number, timeZone: string, now?: Date): boolean;
export declare class CompanionRuntime implements ModuleHost {
    readonly ctx: Context;
    readonly state: CompanionState;
    readonly memory: MemoryEngine;
    appId: string;
    gateway?: GatewayHandle;
    distiller?: MemoryDistiller;
    personaPhotoProvider?: () => {
        filePath: string;
        description: string;
    } | undefined;
    lifeContextProvider?: () => {
        focus: string;
        summary: string;
        nextWakeAt?: number;
        nextWakeReason: string;
    } | undefined;
    private readonly calls;
    private readonly attachments;
    private readonly requests;
    private readonly securedAgents;
    private readonly promptedAgents;
    private readonly agentDisposers;
    private readonly installDisposers;
    private readonly managementAgents;
    private readonly ordinaryTools;
    private readonly lifeLeases;
    private readonly writeOperations;
    private readonly maintenanceCleanups;
    private sendChain;
    private fileRoots;
    private access?;
    private qqConfiguration?;
    private maintenanceGate?;
    private restartLock;
    private _disposed;
    readonly dataDir: string;
    readonly selfSpace = "self:companion";
    readonly taskFiles: TaskFiles;
    readonly delegation: DelegationRegistry;
    get disposed(): boolean;
    private get unavailable();
    constructor(ctx: Context, state: CompanionState, memory: MemoryEngine, appId: string, directory?: string);
    private isLifeFullAccess;
    private publicFileRoots;
    registerOrdinaryTool(definition: ToolDefinition, capability: OrdinaryToolCapability, check?: OrdinaryToolCheck): () => void;
    attachGateway(gateway: GatewayHandle, appId?: string): void;
    configureFileRoots(roots: string[]): void;
    configureQQ(config: ImQQBotConfig): void;
    exportQQConfiguration(): Record<string, unknown>;
    configureAccess(access: AccessControlConfig): void;
    private allowsConversation;
    get maintenance(): boolean;
    get engine(): MemoryEngine;
    requireWritable(): void;
    assertMemoryEnabled(): void;
    beginWriteOperation(controller: AbortController): () => void;
    onMaintenance(cleanup: () => Promise<void>): () => void;
    waitForMaintenance(signal?: AbortSignal): Promise<void>;
    withMaintenance<T>(work: () => Promise<T>, lockAfter?: boolean, options?: {
        skipDistill?: boolean;
    }): Promise<T>;
    private trackAgentDisposer;
    detachAgent(agent: unknown): void;
    composeAgent(agentCtx: Context, agent: DshAgent): void;
    recomposeLiveAgents(): void;
    abortActiveRequests(): void;
    dispose(): void;
    private buildPromptInput;
    bindRecord(record: SessionRecord): Promise<void>;
    private secureAgent;
    beginRequest(agent: unknown, sources: readonly RequestSource[], group: boolean, turnMeta: ActiveTurnMeta, signal?: AbortSignal): string;
    endRequest(agent: unknown, expectedHandle?: string): void;
    skipGroupTurn(agent: unknown): {
        skipped: true;
    };
    isGroupSkipped(agent: unknown): boolean;
    requestKeyFor(agent: unknown): string | undefined;
    private requestContext;
    noteReplyDelivered(agent: unknown, target?: string, text?: string, expectedHandle?: string): void;
    hasDeliveredText(agent: unknown, text: string): boolean;
    private noteCurrentChatToolText;
    hasDeliveredCurrentChatViaTool(agent: unknown): boolean;
    getDeliveredCurrentChatTexts(agent: unknown): string[];
    hasDeliveredFile(agent: unknown, path: string): Promise<boolean>;
    isAdministrator(senderId: string): boolean;
    authorityFor(agent: unknown): RequestAuthority | undefined;
    canApprove(agent: unknown, senderId?: string): boolean;
    noteAttachments(agent: unknown, files: string[]): void;
    allowedInputFiles(agent: unknown): string[];
    private imageDenial;
    private denialFor;
    bindingFor(agent: unknown): ConversationBinding | undefined;
    isLifeAgent(agent: unknown): boolean;
    isHostAgent(agent: unknown): boolean;
    private isScheduledAgent;
    isIdentityActor(agent: unknown): boolean;
    managementAgent(): object;
    spaceFor(agent: unknown): string;
    directoryFor(agent: unknown, kind: 'speech' | 'memes'): Promise<string>;
    recallScopeFor(agent: unknown): {
        scope: 'c2c' | 'group' | 'life';
        peerId: string;
        conversationKey: string;
        speakerPersonIds: string[];
        sharePrivateAcrossChats: boolean;
    };
    conversations(): ConversationRecord[];
    conversation(target: string): ConversationRecord;
    readableConversation(agent: unknown, target: string): ConversationRecord;
    private knownTargetSetFromRaw;
    isLifeTargetAllowed(parsed: ParsedContactTarget, knownSet?: Set<string>): {
        allowed: boolean;
        reason?: string;
    };
    private collectRawCandidates;
    listContactCandidates(): ContactCandidate[];
    contactTargets(agent: unknown): Array<ConversationRecord & {
        current: boolean;
        canRead: boolean;
        canSend: boolean;
        sendBlockedReason?: string;
        members?: Array<{
            target: string;
            memberOpenId: string;
            displayName: string;
            personId?: string;
            canSend: boolean;
            sendBlockedReason?: string;
        }>;
    }>;
    resolveApiKey(provider: 'mimo' | 'minimax'): Promise<string>;
    resolveServiceKey(provider: 'cloudflare' | 'apimart'): Promise<string>;
    credentialStatus(): Promise<Record<CredentialProvider, boolean>>;
    setCredential(provider: CredentialProvider, value: string | null): Promise<void>;
    targetFor(agent: unknown, target?: string, kind?: 'text' | 'speech' | 'memes' | 'file'): ConversationBinding & {
        mentionOpenId?: string;
    };
    validateSendTarget(agent: unknown, target: string | undefined, kind: 'text' | 'speech' | 'memes' | 'file'): void;
    private deliverySignal;
    private effect;
    private serialSend;
    private recordProactiveDelivery;
    sendText(agent: unknown, text: string, target: string | undefined, signal: AbortSignal, opts?: {
        mentionOpenId?: string;
    }): Promise<Record<string, unknown>>;
    sendFile(agent: unknown, absolutePath: string, target: string | undefined, signal: AbortSignal, opts?: {
        summary?: string;
        mediaKind?: 'image' | 'meme' | 'speech' | 'file';
    }): Promise<Record<string, unknown>>;
    install(): void;
}
export {};
//# sourceMappingURL=runtime.d.ts.map
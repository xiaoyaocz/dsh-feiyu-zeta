import type { Context } from '@deepseek-ai/cordis';
import { z } from 'zod';
import type { ConversationBinding, ConversationRecord, SpeechSettings } from '../types.ts';
import { type IdentityProfile } from '../persona/defaults.ts';
export declare const identityProfileSchema: z.ZodObject<{
    name: z.ZodString;
    persona: z.ZodString;
    speakingStyle: z.ZodString;
    habits: z.ZodArray<z.ZodString>;
    mood: z.ZodString;
    currentFocus: z.ZodString;
}, z.core.$strict>;
declare const identityRecordSchema: z.ZodObject<{
    current: z.ZodObject<{
        name: z.ZodString;
        persona: z.ZodString;
        speakingStyle: z.ZodString;
        habits: z.ZodArray<z.ZodString>;
        mood: z.ZodString;
        currentFocus: z.ZodString;
    }, z.core.$strict>;
    revision: z.ZodNumber;
    updatedAt: z.ZodString;
    history: z.ZodArray<z.ZodObject<{
        revision: z.ZodNumber;
        reason: z.ZodString;
        createdAt: z.ZodString;
        sourceSessionId: z.ZodOptional<z.ZodString>;
        before: z.ZodObject<{
            name: z.ZodString;
            persona: z.ZodString;
            speakingStyle: z.ZodString;
            habits: z.ZodArray<z.ZodString>;
            mood: z.ZodString;
            currentFocus: z.ZodString;
        }, z.core.$strict>;
        after: z.ZodObject<{
            name: z.ZodString;
            persona: z.ZodString;
            speakingStyle: z.ZodString;
            habits: z.ZodArray<z.ZodString>;
            mood: z.ZodString;
            currentFocus: z.ZodString;
        }, z.core.$strict>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type IdentityRecord = z.infer<typeof identityRecordSchema>;
export type IdentityView = IdentityProfile & Omit<IdentityRecord, 'current'>;
export declare const identityUpdateSchema: z.ZodObject<{
    expected_revision: z.ZodNumber;
    reason: z.ZodString;
    name: z.ZodOptional<z.ZodString>;
    persona: z.ZodOptional<z.ZodString>;
    speakingStyle: z.ZodOptional<z.ZodString>;
    habits: z.ZodOptional<z.ZodArray<z.ZodString>>;
    mood: z.ZodOptional<z.ZodString>;
    currentFocus: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export type IdentityUpdate = z.infer<typeof identityUpdateSchema>;
export declare const settingsSchema: z.ZodObject<{
    name: z.ZodDefault<z.ZodString>;
    persona: z.ZodDefault<z.ZodString>;
    speakingStyle: z.ZodDefault<z.ZodString>;
    habits: z.ZodDefault<z.ZodArray<z.ZodString>>;
    mood: z.ZodDefault<z.ZodString>;
    currentFocus: z.ZodDefault<z.ZodString>;
    security: z.ZodDefault<z.ZodObject<{
        administrators: z.ZodDefault<z.ZodArray<z.ZodString>>;
        defaultPermissionMode: z.ZodDefault<z.ZodEnum<{
            "danger-full-access": "danger-full-access";
            "workspace-write": "workspace-write";
            "read-only": "read-only";
        }>>;
    }, z.core.$strict>>;
    chat: z.ZodDefault<z.ZodObject<{
        c2cWaitMs: z.ZodDefault<z.ZodNumber>;
        c2cMaxWaitMs: z.ZodDefault<z.ZodNumber>;
        groupWaitMs: z.ZodDefault<z.ZodNumber>;
        groupMentionWaitMs: z.ZodDefault<z.ZodNumber>;
        groupMaxWaitMs: z.ZodDefault<z.ZodNumber>;
        mergeMixedGroupAdmin: z.ZodDefault<z.ZodBoolean>;
        multiBubble: z.ZodDefault<z.ZodBoolean>;
        groupReplyMode: z.ZodDefault<z.ZodEnum<{
            mention_or_name: "mention_or_name";
            mention_only: "mention_only";
            smart_all: "smart_all";
        }>>;
        groupMultiBubble: z.ZodDefault<z.ZodBoolean>;
        groupTriggerAliases: z.ZodDefault<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>;
    memory: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        autoDistill: z.ZodDefault<z.ZodBoolean>;
        distillDelaySec: z.ZodDefault<z.ZodNumber>;
        distillEveryTurns: z.ZodDefault<z.ZodNumber>;
        distillProvider: z.ZodDefault<z.ZodString>;
        distillModel: z.ZodDefault<z.ZodString>;
        distillReasoningEffort: z.ZodDefault<z.ZodString>;
        injectMemories: z.ZodDefault<z.ZodNumber>;
        injectEpisodes: z.ZodDefault<z.ZodNumber>;
        injectChars: z.ZodDefault<z.ZodNumber>;
        sharePrivateAcrossChats: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strict>>;
    conversations: z.ZodDefault<z.ZodObject<{
        allowCrossSend: z.ZodDefault<z.ZodBoolean>;
        allowCrossRead: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strict>>;
    speech: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        provider: z.ZodDefault<z.ZodEnum<{
            mimo: "mimo";
            minimax: "minimax";
        }>>;
        asrEnabled: z.ZodDefault<z.ZodBoolean>;
        mimo: z.ZodDefault<z.ZodObject<{
            model: z.ZodString;
            voice: z.ZodString;
            speed: z.ZodNumber;
            emotion: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        minimax: z.ZodDefault<z.ZodObject<{
            model: z.ZodString;
            voice: z.ZodString;
            speed: z.ZodNumber;
            emotion: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        maxTextCharacters: z.ZodDefault<z.ZodNumber>;
        timeoutMs: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strict>>;
    browser: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        accountId: z.ZodDefault<z.ZodString>;
        maxConcurrent: z.ZodDefault<z.ZodNumber>;
        maxSessionMs: z.ZodDefault<z.ZodNumber>;
        idleTimeoutMs: z.ZodDefault<z.ZodNumber>;
        dailyBudgetMs: z.ZodDefault<z.ZodNumber>;
        actionTimeoutMs: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strict>>;
    images: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        baseUrl: z.ZodDefault<z.ZodString>;
        model: z.ZodDefault<z.ZodString>;
        size: z.ZodDefault<z.ZodString>;
        resolution: z.ZodDefault<z.ZodEnum<{
            "0.5K": "0.5K";
            "1K": "1K";
            "2K": "2K";
            "4K": "4K";
        }>>;
        n: z.ZodDefault<z.ZodNumber>;
        nsfwCheck: z.ZodDefault<z.ZodBoolean>;
        officialFallback: z.ZodDefault<z.ZodBoolean>;
        googleSearch: z.ZodDefault<z.ZodBoolean>;
        googleImageSearch: z.ZodDefault<z.ZodBoolean>;
        version: z.ZodDefault<z.ZodEnum<{
            flare: "flare";
            sunburst: "sunburst";
        }>>;
        quality: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            low: "low";
            medium: "medium";
            high: "high";
            xhigh: "xhigh";
            max: "max";
        }>>;
        outputFormat: z.ZodDefault<z.ZodEnum<{
            png: "png";
            jpeg: "jpeg";
            webp: "webp";
            gif: "gif";
            svg: "svg";
        }>>;
        outputCompression: z.ZodDefault<z.ZodNumber>;
        background: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            opaque: "opaque";
            transparent: "transparent";
        }>>;
        moderation: z.ZodDefault<z.ZodEnum<{
            auto: "auto";
            low: "low";
        }>>;
        complexity: z.ZodDefault<z.ZodEnum<{
            "": "";
            low: "low";
            medium: "medium";
            high: "high";
        }>>;
        frameCount: z.ZodDefault<z.ZodNumber>;
        frameDurationMs: z.ZodDefault<z.ZodNumber>;
        svgModel: z.ZodDefault<z.ZodString>;
        svgReasoningEffort: z.ZodDefault<z.ZodEnum<{
            "": "";
            low: "low";
            medium: "medium";
            high: "high";
            xhigh: "xhigh";
            max: "max";
            none: "none";
            minimal: "minimal";
        }>>;
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        pollIntervalMs: z.ZodDefault<z.ZodNumber>;
        maxWaitMs: z.ZodDefault<z.ZodNumber>;
        maxPromptCharacters: z.ZodDefault<z.ZodNumber>;
        maxImageBytes: z.ZodDefault<z.ZodNumber>;
        dailyLimit: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strict>>;
    deployments: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        acceptedTerms: z.ZodDefault<z.ZodBoolean>;
        workersSubdomain: z.ZodDefault<z.ZodString>;
        deployPrefix: z.ZodDefault<z.ZodString>;
        defaultTtlMinutes: z.ZodDefault<z.ZodNumber>;
        maxFiles: z.ZodDefault<z.ZodNumber>;
        maxFileBytes: z.ZodDefault<z.ZodNumber>;
        maxTotalBytes: z.ZodDefault<z.ZodNumber>;
        timeoutMs: z.ZodDefault<z.ZodNumber>;
        maxActive: z.ZodDefault<z.ZodNumber>;
    }, z.core.$strict>>;
    life: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        fullAccess: z.ZodDefault<z.ZodBoolean>;
        minIntervalMinutes: z.ZodDefault<z.ZodNumber>;
        defaultMinutes: z.ZodDefault<z.ZodNumber>;
        maxMinutes: z.ZodDefault<z.ZodNumber>;
        maxDailyRuns: z.ZodDefault<z.ZodNumber>;
        timeZone: z.ZodDefault<z.ZodString>;
        quietStart: z.ZodDefault<z.ZodNumber>;
        quietEnd: z.ZodDefault<z.ZodNumber>;
        targets: z.ZodDefault<z.ZodArray<z.ZodString>>;
        blockedTargets: z.ZodDefault<z.ZodArray<z.ZodString>>;
        contactAllKnown: z.ZodDefault<z.ZodBoolean>;
        readTargets: z.ZodDefault<z.ZodArray<z.ZodString>>;
        readAllKnown: z.ZodDefault<z.ZodBoolean>;
        allowContact: z.ZodDefault<z.ZodBoolean>;
        allowMemes: z.ZodDefault<z.ZodBoolean>;
        allowSpeech: z.ZodDefault<z.ZodBoolean>;
        dailyContactLimit: z.ZodDefault<z.ZodNumber>;
        contactCooldownMinutes: z.ZodDefault<z.ZodNumber>;
        provider: z.ZodDefault<z.ZodString>;
        model: z.ZodDefault<z.ZodString>;
        reasoningEffort: z.ZodDefault<z.ZodString>;
        preset: z.ZodDefault<z.ZodString>;
        interests: z.ZodDefault<z.ZodString>;
    }, z.core.$strict>>;
    rotation: z.ZodDefault<z.ZodObject<{
        enabled: z.ZodDefault<z.ZodBoolean>;
        groupEnabled: z.ZodDefault<z.ZodBoolean>;
        c2cEnabled: z.ZodDefault<z.ZodBoolean>;
        mode: z.ZodDefault<z.ZodEnum<{
            interval: "interval";
            daily: "daily";
        }>>;
        groupIntervalHours: z.ZodDefault<z.ZodNumber>;
        c2cIntervalHours: z.ZodDefault<z.ZodNumber>;
        dailyHour: z.ZodDefault<z.ZodNumber>;
        maxMessages: z.ZodDefault<z.ZodNumber>;
        maxTokens: z.ZodDefault<z.ZodNumber>;
        keepRecentTurns: z.ZodDefault<z.ZodNumber>;
        distillBeforeRotate: z.ZodDefault<z.ZodBoolean>;
        notifyOnRotate: z.ZodDefault<z.ZodBoolean>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type CompanionSettings = z.infer<typeof settingsSchema>;
export type ChatBatchSettings = CompanionSettings['chat'];
export type GroupReplyMode = CompanionSettings['chat']['groupReplyMode'];
export type ImageSettings = CompanionSettings['images'];
export type RotationSettings = CompanionSettings['rotation'];
export declare const defaultSettings: () => CompanionSettings;
declare const lifeSchema: z.ZodObject<{
    nextWakeAt: z.ZodOptional<z.ZodNumber>;
    nextWakeReason: z.ZodDefault<z.ZodString>;
    planRevision: z.ZodDefault<z.ZodNumber>;
    runId: z.ZodOptional<z.ZodString>;
    claimedRunId: z.ZodOptional<z.ZodString>;
    runDay: z.ZodDefault<z.ZodString>;
    runCount: z.ZodDefault<z.ZodNumber>;
    planningInitialized: z.ZodDefault<z.ZodBoolean>;
    sessionId: z.ZodOptional<z.ZodString>;
    scheduleId: z.ZodOptional<z.ZodString>;
    lastRunAt: z.ZodDefault<z.ZodNumber>;
    lastFinishedAt: z.ZodDefault<z.ZodNumber>;
    status: z.ZodDefault<z.ZodEnum<{
        disabled: "disabled";
        error: "error";
        idle: "idle";
        running: "running";
    }>>;
    summary: z.ZodDefault<z.ZodString>;
    focus: z.ZodDefault<z.ZodString>;
    error: z.ZodOptional<z.ZodString>;
    contactDay: z.ZodDefault<z.ZodString>;
    contactCount: z.ZodDefault<z.ZodNumber>;
    contacts: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodNumber>>;
}, z.core.$strip>;
export type LifeState = z.infer<typeof lifeSchema>;
declare const effectSchema: z.ZodObject<{
    status: z.ZodEnum<{
        unknown: "unknown";
        pending: "pending";
        succeeded: "succeeded";
        failed: "failed";
    }>;
    kind: z.ZodString;
    target: z.ZodString;
    createdAt: z.ZodNumber;
    result: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type EffectRecord = z.infer<typeof effectSchema>;
declare const migrationSchema: z.ZodObject<{
    backupId: z.ZodString;
    backupDigest: z.ZodDefault<z.ZodString>;
    status: z.ZodEnum<{
        restoring: "restoring";
        complete: "complete";
    }>;
    dataRoot: z.ZodString;
    workspaceRoot: z.ZodString;
    restartRequired: z.ZodBoolean;
    qqPaused: z.ZodBoolean;
    activationPending: z.ZodDefault<z.ZodBoolean>;
    pathMappings: z.ZodRecord<z.ZodString, z.ZodString>;
    pendingSchedules: z.ZodDefault<z.ZodArray<z.ZodUnknown>>;
    groupBuffers: z.ZodDefault<z.ZodArray<z.ZodUnknown>>;
    error: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type MigrationState = z.infer<typeof migrationSchema>;
export declare const stateSnapshotSchema: z.ZodObject<{
    version: z.ZodLiteral<2>;
    tables: z.ZodObject<{
        settings: z.ZodRecord<z.ZodString, z.ZodObject<{
            name: z.ZodDefault<z.ZodString>;
            persona: z.ZodDefault<z.ZodString>;
            speakingStyle: z.ZodDefault<z.ZodString>;
            habits: z.ZodDefault<z.ZodArray<z.ZodString>>;
            mood: z.ZodDefault<z.ZodString>;
            currentFocus: z.ZodDefault<z.ZodString>;
            security: z.ZodDefault<z.ZodObject<{
                administrators: z.ZodDefault<z.ZodArray<z.ZodString>>;
                defaultPermissionMode: z.ZodDefault<z.ZodEnum<{
                    "danger-full-access": "danger-full-access";
                    "workspace-write": "workspace-write";
                    "read-only": "read-only";
                }>>;
            }, z.core.$strict>>;
            chat: z.ZodDefault<z.ZodObject<{
                c2cWaitMs: z.ZodDefault<z.ZodNumber>;
                c2cMaxWaitMs: z.ZodDefault<z.ZodNumber>;
                groupWaitMs: z.ZodDefault<z.ZodNumber>;
                groupMentionWaitMs: z.ZodDefault<z.ZodNumber>;
                groupMaxWaitMs: z.ZodDefault<z.ZodNumber>;
                mergeMixedGroupAdmin: z.ZodDefault<z.ZodBoolean>;
                multiBubble: z.ZodDefault<z.ZodBoolean>;
                groupReplyMode: z.ZodDefault<z.ZodEnum<{
                    mention_or_name: "mention_or_name";
                    mention_only: "mention_only";
                    smart_all: "smart_all";
                }>>;
                groupMultiBubble: z.ZodDefault<z.ZodBoolean>;
                groupTriggerAliases: z.ZodDefault<z.ZodArray<z.ZodString>>;
            }, z.core.$strict>>;
            memory: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                autoDistill: z.ZodDefault<z.ZodBoolean>;
                distillDelaySec: z.ZodDefault<z.ZodNumber>;
                distillEveryTurns: z.ZodDefault<z.ZodNumber>;
                distillProvider: z.ZodDefault<z.ZodString>;
                distillModel: z.ZodDefault<z.ZodString>;
                distillReasoningEffort: z.ZodDefault<z.ZodString>;
                injectMemories: z.ZodDefault<z.ZodNumber>;
                injectEpisodes: z.ZodDefault<z.ZodNumber>;
                injectChars: z.ZodDefault<z.ZodNumber>;
                sharePrivateAcrossChats: z.ZodDefault<z.ZodBoolean>;
            }, z.core.$strict>>;
            conversations: z.ZodDefault<z.ZodObject<{
                allowCrossSend: z.ZodDefault<z.ZodBoolean>;
                allowCrossRead: z.ZodDefault<z.ZodBoolean>;
            }, z.core.$strict>>;
            speech: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                provider: z.ZodDefault<z.ZodEnum<{
                    mimo: "mimo";
                    minimax: "minimax";
                }>>;
                asrEnabled: z.ZodDefault<z.ZodBoolean>;
                mimo: z.ZodDefault<z.ZodObject<{
                    model: z.ZodString;
                    voice: z.ZodString;
                    speed: z.ZodNumber;
                    emotion: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>>;
                minimax: z.ZodDefault<z.ZodObject<{
                    model: z.ZodString;
                    voice: z.ZodString;
                    speed: z.ZodNumber;
                    emotion: z.ZodOptional<z.ZodString>;
                }, z.core.$strict>>;
                maxTextCharacters: z.ZodDefault<z.ZodNumber>;
                timeoutMs: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strict>>;
            browser: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                accountId: z.ZodDefault<z.ZodString>;
                maxConcurrent: z.ZodDefault<z.ZodNumber>;
                maxSessionMs: z.ZodDefault<z.ZodNumber>;
                idleTimeoutMs: z.ZodDefault<z.ZodNumber>;
                dailyBudgetMs: z.ZodDefault<z.ZodNumber>;
                actionTimeoutMs: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strict>>;
            images: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                baseUrl: z.ZodDefault<z.ZodString>;
                model: z.ZodDefault<z.ZodString>;
                size: z.ZodDefault<z.ZodString>;
                resolution: z.ZodDefault<z.ZodEnum<{
                    "0.5K": "0.5K";
                    "1K": "1K";
                    "2K": "2K";
                    "4K": "4K";
                }>>;
                n: z.ZodDefault<z.ZodNumber>;
                nsfwCheck: z.ZodDefault<z.ZodBoolean>;
                officialFallback: z.ZodDefault<z.ZodBoolean>;
                googleSearch: z.ZodDefault<z.ZodBoolean>;
                googleImageSearch: z.ZodDefault<z.ZodBoolean>;
                version: z.ZodDefault<z.ZodEnum<{
                    flare: "flare";
                    sunburst: "sunburst";
                }>>;
                quality: z.ZodDefault<z.ZodEnum<{
                    auto: "auto";
                    low: "low";
                    medium: "medium";
                    high: "high";
                    xhigh: "xhigh";
                    max: "max";
                }>>;
                outputFormat: z.ZodDefault<z.ZodEnum<{
                    png: "png";
                    jpeg: "jpeg";
                    webp: "webp";
                    gif: "gif";
                    svg: "svg";
                }>>;
                outputCompression: z.ZodDefault<z.ZodNumber>;
                background: z.ZodDefault<z.ZodEnum<{
                    auto: "auto";
                    opaque: "opaque";
                    transparent: "transparent";
                }>>;
                moderation: z.ZodDefault<z.ZodEnum<{
                    auto: "auto";
                    low: "low";
                }>>;
                complexity: z.ZodDefault<z.ZodEnum<{
                    "": "";
                    low: "low";
                    medium: "medium";
                    high: "high";
                }>>;
                frameCount: z.ZodDefault<z.ZodNumber>;
                frameDurationMs: z.ZodDefault<z.ZodNumber>;
                svgModel: z.ZodDefault<z.ZodString>;
                svgReasoningEffort: z.ZodDefault<z.ZodEnum<{
                    "": "";
                    low: "low";
                    medium: "medium";
                    high: "high";
                    xhigh: "xhigh";
                    max: "max";
                    none: "none";
                    minimal: "minimal";
                }>>;
                timeoutMs: z.ZodDefault<z.ZodNumber>;
                pollIntervalMs: z.ZodDefault<z.ZodNumber>;
                maxWaitMs: z.ZodDefault<z.ZodNumber>;
                maxPromptCharacters: z.ZodDefault<z.ZodNumber>;
                maxImageBytes: z.ZodDefault<z.ZodNumber>;
                dailyLimit: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strict>>;
            deployments: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                acceptedTerms: z.ZodDefault<z.ZodBoolean>;
                workersSubdomain: z.ZodDefault<z.ZodString>;
                deployPrefix: z.ZodDefault<z.ZodString>;
                defaultTtlMinutes: z.ZodDefault<z.ZodNumber>;
                maxFiles: z.ZodDefault<z.ZodNumber>;
                maxFileBytes: z.ZodDefault<z.ZodNumber>;
                maxTotalBytes: z.ZodDefault<z.ZodNumber>;
                timeoutMs: z.ZodDefault<z.ZodNumber>;
                maxActive: z.ZodDefault<z.ZodNumber>;
            }, z.core.$strict>>;
            life: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                fullAccess: z.ZodDefault<z.ZodBoolean>;
                minIntervalMinutes: z.ZodDefault<z.ZodNumber>;
                defaultMinutes: z.ZodDefault<z.ZodNumber>;
                maxMinutes: z.ZodDefault<z.ZodNumber>;
                maxDailyRuns: z.ZodDefault<z.ZodNumber>;
                timeZone: z.ZodDefault<z.ZodString>;
                quietStart: z.ZodDefault<z.ZodNumber>;
                quietEnd: z.ZodDefault<z.ZodNumber>;
                targets: z.ZodDefault<z.ZodArray<z.ZodString>>;
                blockedTargets: z.ZodDefault<z.ZodArray<z.ZodString>>;
                contactAllKnown: z.ZodDefault<z.ZodBoolean>;
                readTargets: z.ZodDefault<z.ZodArray<z.ZodString>>;
                readAllKnown: z.ZodDefault<z.ZodBoolean>;
                allowContact: z.ZodDefault<z.ZodBoolean>;
                allowMemes: z.ZodDefault<z.ZodBoolean>;
                allowSpeech: z.ZodDefault<z.ZodBoolean>;
                dailyContactLimit: z.ZodDefault<z.ZodNumber>;
                contactCooldownMinutes: z.ZodDefault<z.ZodNumber>;
                provider: z.ZodDefault<z.ZodString>;
                model: z.ZodDefault<z.ZodString>;
                reasoningEffort: z.ZodDefault<z.ZodString>;
                preset: z.ZodDefault<z.ZodString>;
                interests: z.ZodDefault<z.ZodString>;
            }, z.core.$strict>>;
            rotation: z.ZodDefault<z.ZodObject<{
                enabled: z.ZodDefault<z.ZodBoolean>;
                groupEnabled: z.ZodDefault<z.ZodBoolean>;
                c2cEnabled: z.ZodDefault<z.ZodBoolean>;
                mode: z.ZodDefault<z.ZodEnum<{
                    interval: "interval";
                    daily: "daily";
                }>>;
                groupIntervalHours: z.ZodDefault<z.ZodNumber>;
                c2cIntervalHours: z.ZodDefault<z.ZodNumber>;
                dailyHour: z.ZodDefault<z.ZodNumber>;
                maxMessages: z.ZodDefault<z.ZodNumber>;
                maxTokens: z.ZodDefault<z.ZodNumber>;
                keepRecentTurns: z.ZodDefault<z.ZodNumber>;
                distillBeforeRotate: z.ZodDefault<z.ZodBoolean>;
                notifyOnRotate: z.ZodDefault<z.ZodBoolean>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        identity: z.ZodRecord<z.ZodString, z.ZodObject<{
            current: z.ZodObject<{
                name: z.ZodString;
                persona: z.ZodString;
                speakingStyle: z.ZodString;
                habits: z.ZodArray<z.ZodString>;
                mood: z.ZodString;
                currentFocus: z.ZodString;
            }, z.core.$strict>;
            revision: z.ZodNumber;
            updatedAt: z.ZodString;
            history: z.ZodArray<z.ZodObject<{
                revision: z.ZodNumber;
                reason: z.ZodString;
                createdAt: z.ZodString;
                sourceSessionId: z.ZodOptional<z.ZodString>;
                before: z.ZodObject<{
                    name: z.ZodString;
                    persona: z.ZodString;
                    speakingStyle: z.ZodString;
                    habits: z.ZodArray<z.ZodString>;
                    mood: z.ZodString;
                    currentFocus: z.ZodString;
                }, z.core.$strict>;
                after: z.ZodObject<{
                    name: z.ZodString;
                    persona: z.ZodString;
                    speakingStyle: z.ZodString;
                    habits: z.ZodArray<z.ZodString>;
                    mood: z.ZodString;
                    currentFocus: z.ZodString;
                }, z.core.$strict>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        bindings: z.ZodRecord<z.ZodString, z.ZodObject<{
            key: z.ZodString;
            appId: z.ZodString;
            scope: z.ZodEnum<{
                c2c: "c2c";
                group: "group";
            }>;
            peerId: z.ZodString;
            sessionId: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        conversations: z.ZodRecord<z.ZodString, z.ZodObject<{
            key: z.ZodString;
            appId: z.ZodString;
            scope: z.ZodEnum<{
                c2c: "c2c";
                group: "group";
            }>;
            peerId: z.ZodString;
            target: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            alias: z.ZodOptional<z.ZodString>;
            sessionId: z.ZodOptional<z.ZodString>;
            lastSeenAt: z.ZodNumber;
            active: z.ZodBoolean;
            activeObservedAt: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        life: z.ZodRecord<z.ZodString, z.ZodObject<{
            nextWakeAt: z.ZodOptional<z.ZodNumber>;
            nextWakeReason: z.ZodDefault<z.ZodString>;
            planRevision: z.ZodDefault<z.ZodNumber>;
            runId: z.ZodOptional<z.ZodString>;
            claimedRunId: z.ZodOptional<z.ZodString>;
            runDay: z.ZodDefault<z.ZodString>;
            runCount: z.ZodDefault<z.ZodNumber>;
            planningInitialized: z.ZodDefault<z.ZodBoolean>;
            sessionId: z.ZodOptional<z.ZodString>;
            scheduleId: z.ZodOptional<z.ZodString>;
            lastRunAt: z.ZodDefault<z.ZodNumber>;
            lastFinishedAt: z.ZodDefault<z.ZodNumber>;
            status: z.ZodDefault<z.ZodEnum<{
                disabled: "disabled";
                error: "error";
                idle: "idle";
                running: "running";
            }>>;
            summary: z.ZodDefault<z.ZodString>;
            focus: z.ZodDefault<z.ZodString>;
            error: z.ZodOptional<z.ZodString>;
            contactDay: z.ZodDefault<z.ZodString>;
            contactCount: z.ZodDefault<z.ZodNumber>;
            contacts: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodNumber>>;
        }, z.core.$strip>>;
        effects: z.ZodRecord<z.ZodString, z.ZodObject<{
            status: z.ZodEnum<{
                unknown: "unknown";
                pending: "pending";
                succeeded: "succeeded";
                failed: "failed";
            }>;
            kind: z.ZodString;
            target: z.ZodString;
            createdAt: z.ZodNumber;
            result: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            error: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strict>;
}, z.core.$strict>;
export type StateSnapshot = z.infer<typeof stateSnapshotSchema>;
export declare const PUBLIC_SPACE = "self:companion";
export declare const spaceDirectory: (space: string) => string;
export declare function qqConversationKey(appId: string, scope: 'c2c' | 'group', peerId: string): string;
interface IdentityWriteContext {
    sourceSessionId?: string;
    signal?: AbortSignal;
    beforeCommit?: () => void;
}
interface SettingsWriteOptions extends IdentityWriteContext {
    expectedIdentityRevision?: number;
    preserveIdentity?: boolean;
    reason?: string;
    onCommitted?: (snapshot: {
        settings: CompanionSettings;
        identity: IdentityView;
    }) => void;
}
export declare function isDomainClosedError(err: unknown): boolean;
export declare class CompanionState {
    private readonly domain;
    private settingsChain;
    private writeChain;
    private closing;
    private _closed;
    private closePromise?;
    private constructor();
    get closed(): boolean;
    static open(ctx: Context): Promise<CompanionState>;
    get settings(): CompanionSettings;
    get identity(): IdentityView;
    get speech(): SpeechSettings;
    private serializeSettings;
    private serial;
    private commitIdentity;
    updateIdentity(input: IdentityUpdate, context?: IdentityWriteContext): Promise<IdentityView>;
    setMoodQuietly(patch: {
        mood?: string;
        currentFocus?: string;
    }): Promise<IdentityView>;
    resetIdentity(expectedRevision?: number): Promise<IdentityView>;
    setSettings(value: unknown, options?: SettingsWriteOptions): Promise<CompanionSettings>;
    patchSettings(changes: unknown, options?: SettingsWriteOptions): Promise<CompanionSettings>;
    private commitSettings;
    bindings(): ConversationBinding[];
    binding(sessionId: string): ConversationBinding | undefined;
    bind(binding: ConversationBinding): Promise<void>;
    conversations(appId?: string): ConversationRecord[];
    observeConversation(input: {
        appId: string;
        scope: 'c2c' | 'group';
        peerId: string;
        title?: string;
        sessionId?: string;
        active?: boolean;
        seenAt?: number;
    }): Promise<ConversationRecord>;
    renameConversation(appId: string, destination: string, alias: string): Promise<ConversationRecord>;
    get life(): LifeState;
    updateLife(fn: (current: LifeState) => LifeState): Promise<LifeState>;
    effect(id: string): EffectRecord | undefined;
    putEffect(id: string, effect: EffectRecord): Promise<void>;
    get migration(): MigrationState | undefined;
    setMigration(value: z.input<typeof migrationSchema>): Promise<void>;
    consumeMigrationGroup(appId: string, peerId: string): Promise<void>;
    clearRuntimeData(): Promise<{
        bindingsCleared: number;
        conversationsCleared: number;
        effectsCleared: number;
        sessionIds: string[];
    }>;
    snapshot(): Promise<StateSnapshot>;
    restoreSnapshot(snapshot: StateSnapshot): Promise<void>;
    close(): Promise<void>;
}
export {};
//# sourceMappingURL=state.d.ts.map
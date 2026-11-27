import type { GroupReplyMode } from '../core/state.ts';
export type GroupTriggerReason = 'mention' | 'reply_to_bot' | 'name_call' | 'bystander' | 'ignored';
export declare function matchesBotName(text: string, botName: string, aliases?: readonly string[]): boolean;
export declare function evaluateGroupTrigger(input: {
    mode: GroupReplyMode;
    mentionedBot: boolean;
    mentionedOtherOnly: boolean;
    repliedToBot: boolean;
    text: string;
    botName: string;
    aliases?: readonly string[];
}): {
    shouldProcess: boolean;
    triggerReason: GroupTriggerReason;
};
//# sourceMappingURL=group-trigger.d.ts.map
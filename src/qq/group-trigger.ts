import type { GroupReplyMode } from '../core/state.ts';

export type GroupTriggerReason = 'mention' | 'reply_to_bot' | 'name_call' | 'bystander' | 'ignored';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function matchesBotName(text: string, botName: string, aliases?: readonly string[]): boolean {
  const cleanText = text.trim();
  if (!cleanText) return false;

  const candidates = new Set<string>();
  for (const raw of [botName, ...(aliases ?? [])]) {
    const clean = raw?.trim();
    if (clean && clean.length >= 2) {
      candidates.add(clean);
    }
  }
  if (!candidates.size) return false;

  const lowerText = cleanText.toLowerCase();
  for (const candidate of candidates) {
    if (/^[A-Za-z0-9_]+$/u.test(candidate)) {
      const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegex(candidate)}(?![A-Za-z0-9_])`, 'i');
      if (re.test(cleanText)) return true;
    } else if (lowerText.includes(candidate.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export function evaluateGroupTrigger(input: {
  mode: GroupReplyMode;
  mentionedBot: boolean;
  mentionedOtherOnly: boolean;
  repliedToBot: boolean;
  text: string;
  botName: string;
  aliases?: readonly string[];
}): { shouldProcess: boolean; triggerReason: GroupTriggerReason } {
  if (input.mentionedBot) {
    return { shouldProcess: true, triggerReason: 'mention' };
  }
  if (input.mode === 'mention_only') {
    return { shouldProcess: false, triggerReason: 'ignored' };
  }
  if (input.repliedToBot) {
    return { shouldProcess: true, triggerReason: 'reply_to_bot' };
  }
  if (input.mode === 'mention_or_name') {
    if (input.mentionedOtherOnly) {
      return { shouldProcess: false, triggerReason: 'ignored' };
    }
    if (matchesBotName(input.text, input.botName, input.aliases)) {
      return { shouldProcess: true, triggerReason: 'name_call' };
    }
    return { shouldProcess: false, triggerReason: 'ignored' };
  }
  return { shouldProcess: true, triggerReason: 'bystander' };
}

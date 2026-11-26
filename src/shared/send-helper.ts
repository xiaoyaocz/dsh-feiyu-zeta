import type { Logger } from '../types.ts';

export async function safeReply(
  reply: (text: string) => Promise<unknown>,
  text: string,
  logger: Logger,
  tag: string,
): Promise<void> {
  try {
    await reply(text);
  } catch (err) {
    logger.error(`${tag}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

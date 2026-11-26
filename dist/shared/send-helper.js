export async function safeReply(reply, text, logger, tag) {
    try {
        await reply(text);
    }
    catch (err) {
        logger.error(`${tag}: ${err instanceof Error ? err.message : String(err)}`);
    }
}
//# sourceMappingURL=send-helper.js.map
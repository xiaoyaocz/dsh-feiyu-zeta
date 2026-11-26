/**
 * Produce search tokens combining Latin/alphanumeric words and CJK unigrams/bigrams
 * so SQLite FTS5 (`unicode61`) can accurately match Chinese phrases without native CJK segmentation.
 */
export declare function tokenizeForSearch(text: string): string;
/**
 * Build a safe FTS5 MATCH query expression. Every token is double-quoted
 * so punctuation (`C++`, `-`, `*`, quotes) can never trigger FTS5 syntax errors.
 */
export declare function buildFtsQuery(query: string): string | null;
//# sourceMappingURL=tokenizer.d.ts.map
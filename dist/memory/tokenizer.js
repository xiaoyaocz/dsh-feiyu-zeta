const CJK_RUN = /[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/gu;
const LATIN_WORD = /[a-z0-9_]{2,}/giu;
/**
 * Produce search tokens combining Latin/alphanumeric words and CJK unigrams/bigrams
 * so SQLite FTS5 (`unicode61`) can accurately match Chinese phrases without native CJK segmentation.
 */
export function tokenizeForSearch(text) {
    const input = text.normalize('NFKC').trim();
    if (!input)
        return '';
    const tokens = new Set();
    for (const match of input.matchAll(LATIN_WORD)) {
        const word = match[0].toLowerCase();
        if (word.length <= 64)
            tokens.add(word);
    }
    for (const match of input.matchAll(CJK_RUN)) {
        const run = match[0];
        const chars = Array.from(run);
        if (chars.length === 1) {
            tokens.add(chars[0]);
            continue;
        }
        for (let i = 0; i < chars.length - 1; i++) {
            tokens.add(chars[i] + chars[i + 1]);
        }
        if (chars.length <= 6) {
            for (const ch of chars)
                tokens.add(ch);
        }
    }
    return [...tokens].join(' ');
}
/**
 * Build a safe FTS5 MATCH query expression. Every token is double-quoted
 * so punctuation (`C++`, `-`, `*`, quotes) can never trigger FTS5 syntax errors.
 */
export function buildFtsQuery(query) {
    const input = query.normalize('NFKC').trim();
    if (!input)
        return null;
    const tokens = new Set();
    for (const match of input.matchAll(LATIN_WORD)) {
        const w = match[0].toLowerCase().slice(0, 64);
        if (w)
            tokens.add(w);
    }
    for (const match of input.matchAll(CJK_RUN)) {
        const chars = Array.from(match[0]);
        if (chars.length === 1) {
            tokens.add(chars[0]);
        }
        else {
            for (let i = 0; i < chars.length - 1; i++) {
                tokens.add(chars[i] + chars[i + 1]);
            }
        }
    }
    if (tokens.size === 0)
        return null;
    return [...tokens]
        .slice(0, 24)
        .map((t) => `"${t.replaceAll('"', '')}"`)
        .filter((t) => t !== '""')
        .join(' OR ') || null;
}
//# sourceMappingURL=tokenizer.js.map
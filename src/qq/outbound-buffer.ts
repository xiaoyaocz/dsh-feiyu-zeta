export function stripBubbleDelimiters(text: string): string {
  const raw = text.trim();
  if (!raw || !raw.includes('|||')) return raw;

  const lines = raw.split('\n');
  let inFence = false;
  return lines
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence || !line.includes('|||')) return line;
      return line.replace(/\s*\|\|\|\s*/g, '\n');
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitBubbles(text: string, maxBubbles = 5): string[] {
  const raw = text.trim();
  if (!raw) return [];

  // Preserve fenced code blocks so ||| inside code samples never splits a bubble.
  const segments: string[] = [];
  let current = '';
  let inFence = false;
  const lines = raw.split('\n');

  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li]!;
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      current += (current ? '\n' : '') + line;
      continue;
    }
    if (inFence || !line.includes('|||')) {
      current += (current ? '\n' : '') + line;
      continue;
    }

    const parts = line.split('|||');
    for (let pi = 0; pi < parts.length; pi += 1) {
      const part = parts[pi]!;
      if (pi === 0) {
        current += (current ? '\n' : '') + part;
        const flushed = current.trim();
        if (flushed) segments.push(flushed);
        current = '';
      } else if (pi < parts.length - 1) {
        const mid = part.trim();
        if (mid) segments.push(mid);
      } else {
        current = part;
      }
    }
  }

  const tail = current.trim();
  if (tail) segments.push(tail);
  if (segments.length <= maxBubbles) return segments;

  const head = segments.slice(0, maxBubbles - 1);
  const rest = segments.slice(maxBubbles - 1).join('\n');
  return [...head, rest];
}

export class OutboundBuffer {
  private readonly items: string[] = [];
  private flushedCount = 0;

  push(text: string): void {
    const cleaned = text.trim();
    if (cleaned) this.items.push(cleaned);
  }

  hasAny(): boolean {
    return this.items.length > 0 || this.flushedCount > 0;
  }

  peekJoined(): string {
    return this.items.join('\n').trim();
  }

  drain(splitMultiBubble: boolean, maxBubbles = 5): string[] {
    if (!this.items.length) return [];
    const joined = this.items.splice(0, this.items.length).join('\n').trim();
    if (!joined) return [];
    this.flushedCount += 1;
    if (!splitMultiBubble) {
      const cleaned = stripBubbleDelimiters(joined);
      return cleaned ? [cleaned] : [];
    }
    return splitBubbles(joined, maxBubbles);
  }

  clear(): void {
    this.items.length = 0;
  }
}

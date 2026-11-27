export declare function stripBubbleDelimiters(text: string): string;
export declare function splitBubbles(text: string, maxBubbles?: number): string[];
export declare class OutboundBuffer {
    private readonly items;
    private flushedCount;
    push(text: string): void;
    hasAny(): boolean;
    peekJoined(): string;
    drain(splitMultiBubble: boolean, maxBubbles?: number): string[];
    clear(): void;
}
//# sourceMappingURL=outbound-buffer.d.ts.map
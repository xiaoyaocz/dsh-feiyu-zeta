import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
export type OrdinaryToolCapability = 'query' | 'transform' | 'create';
export type OrdinaryToolCheck = (args: unknown) => string | undefined;
export declare function isOrdinaryToolCapability(value: unknown): value is OrdinaryToolCapability;
export declare function isSensitiveTool(name: string): boolean;
export declare class ToolCapabilityRegistry {
    private readonly grants;
    register(definition: ToolDefinition, capability: OrdinaryToolCapability, check?: OrdinaryToolCheck): () => void;
    evaluate(definition: unknown, args: unknown): {
        capability: OrdinaryToolCapability;
        denial?: string;
    } | undefined;
}
//# sourceMappingURL=tool-capabilities.d.ts.map
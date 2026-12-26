export interface DiscoveryStep {
    readonly tool: string;
    readonly mode: "read" | "inspect" | "prepare" | "write" | "recover";
    readonly effect: string;
    readonly optional?: true;
    readonly requiresDurableWriter?: true;
}
interface DiscoveryIntent {
    readonly intent: string;
    readonly aliases?: readonly string[];
    readonly owner: string;
    readonly layer: "workflow" | "generic" | "domain";
    readonly steps: readonly DiscoveryStep[];
    readonly alternatives?: readonly DiscoveryStep[];
    readonly constraints?: readonly string[];
}
/** Exact, bounded exemplars. Registration, runtime and profile policy remain server-owned. */
export declare const discoveryIntents: readonly DiscoveryIntent[];
export {};

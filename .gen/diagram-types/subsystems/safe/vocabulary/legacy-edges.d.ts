import type { SafeEdge } from "./types.ts";
type Pair = NonNullable<SafeEdge["connections"]>[number];
type PairedEdge = SafeEdge & {
    connections: Pair[];
};
export declare const coreEdges: PairedEdge[];
export declare const aiEdges: SafeEdge[];
export declare const sharedAiEdges: {
    id: string;
    label: string;
    documentation?: import("../../base/notation.ts").DocumentationLink[];
    sources: string[];
    targets: string[];
    connections: {
        source: string;
        target: string;
    }[];
    allowSelf?: boolean;
    allowParallel?: boolean;
    maxIncoming?: number;
    maxOutgoing?: number;
    singleOwner?: boolean;
    universalKind?: import("../../base/notation.ts").UniversalRelationshipKind;
    properties?: Record<string, import("../../base/notation.ts").PropertySpec>;
    category: string;
    description: string;
}[];
export {};

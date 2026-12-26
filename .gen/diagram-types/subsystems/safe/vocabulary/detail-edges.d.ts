import type { SafeEdge } from "./types.ts";
export type SafeConnection = NonNullable<SafeEdge["connections"]>[number];
export declare function safePairs(sources: string, targets: string): SafeConnection[];
export declare const safeDetailConnections: Readonly<Record<string, SafeConnection[]>>;
export declare const safeDetailEdges: SafeEdge[];

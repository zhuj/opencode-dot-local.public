import { type ConnectionLayoutPreferences, type EdgeGeometry, type EdgeRouting } from "./contracts.js";
export declare const DEFAULT_RELATION_DIRECTION: "reverse";
export declare const DEFAULT_CONNECTION_ROUTING: "smooth";
export declare const DEFAULT_EDGE_OVERLAP: "none";
export declare const DEFAULT_MINIMUM_NODE_DISTANCE = 24;
export declare const MIN_NODE_DISTANCE = 4;
export declare const MAX_NODE_DISTANCE = 240;
export declare const DEFAULT_MINIMUM_NODE_EDGE_DISTANCE = 10;
export declare const MIN_NODE_EDGE_DISTANCE = 4;
export declare const MAX_NODE_EDGE_DISTANCE = 120;
export declare const DEFAULT_MINIMUM_EDGE_DISTANCE = 18;
export declare const MIN_EDGE_DISTANCE = 4;
export declare const MAX_EDGE_DISTANCE = 120;
export type ResolvedConnectionPreferences = Required<ConnectionLayoutPreferences>;
export declare const DEFAULT_CONNECTION_PREFERENCES: Readonly<ResolvedConnectionPreferences>;
/** Resolve a calculation's overrides without filling or mutating the saved document. */
export declare function resolveConnectionPreferences(saved?: ConnectionLayoutPreferences | null, overrides?: ConnectionLayoutPreferences | null): ResolvedConnectionPreferences;
/** An occurrence's explicit shape wins; missing routing borrows the view's policy. */
export declare function effectiveEdgeRouting(edge: Pick<EdgeGeometry, "routing">, saved?: ConnectionLayoutPreferences): EdgeRouting;

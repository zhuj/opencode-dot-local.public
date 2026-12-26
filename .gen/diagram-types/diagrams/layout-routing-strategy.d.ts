import type { ConnectionLayoutPreferences, EdgeOverlap } from "./contracts.js";
/** A request choice, not a persisted view preference. */
export declare const ROUTING_STRATEGIES: readonly ["separate", "balanced", "share-by-type", "share-all"];
export type RoutingStrategy = (typeof ROUTING_STRATEGIES)[number];
export interface LayoutRoutingSelection extends ConnectionLayoutPreferences {
    routingStrategy?: RoutingStrategy;
    /** Compatibility input for the existing route-only API. */
    crossingPolicy?: "avoid" | "balanced";
    preserveManualRoutes?: boolean;
    resetRoutes?: boolean;
    routeEdges?: boolean;
}
export declare function isBalancedRouting(options: LayoutRoutingSelection): boolean;
export declare function routingStrategyFor(options: LayoutRoutingSelection): RoutingStrategy;
export declare function edgeOverlapForRoutingStrategy(strategy: RoutingStrategy): EdgeOverlap;
/** Normalize before saved defaults, so an explicit strategy owns its dependent choices. */
export declare function normalizeRoutingStrategy<T extends LayoutRoutingSelection>(options: T): T;

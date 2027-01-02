import type { ConnectionLayoutPreferences, EdgeOverlap } from "./contracts.js";

/** A request choice, not a persisted view preference. */
export const ROUTING_STRATEGIES = ["separate", "balanced", "share-by-type", "share-all"] as const;
export type RoutingStrategy = (typeof ROUTING_STRATEGIES)[number];

export interface LayoutRoutingSelection extends ConnectionLayoutPreferences {
  routingStrategy?: RoutingStrategy;
  /** Compatibility input for the existing route-only API. */
  crossingPolicy?: "avoid" | "balanced";
  preserveManualRoutes?: boolean;
  resetRoutes?: boolean;
  routeEdges?: boolean;
}

export function isBalancedRouting(options: LayoutRoutingSelection): boolean {
  return options.routingStrategy === "balanced" || options.crossingPolicy === "balanced";
}

export function routingStrategyFor(options: LayoutRoutingSelection): RoutingStrategy {
  return (
    options.routingStrategy ??
    (options.crossingPolicy === "balanced"
      ? "balanced"
      : options.edgeOverlap === "by-type"
        ? "share-by-type"
        : options.edgeOverlap === "all"
          ? "share-all"
          : "separate")
  );
}

export function edgeOverlapForRoutingStrategy(strategy: RoutingStrategy): EdgeOverlap {
  return strategy === "share-by-type" ? "by-type" : strategy === "share-all" ? "all" : "none";
}

/** Normalize before saved defaults, so an explicit strategy owns its dependent choices. */
export function normalizeRoutingStrategy<T extends LayoutRoutingSelection>(options: T): T {
  const strategy = options.routingStrategy;
  if (strategy === undefined) return options;
  if (!ROUTING_STRATEGIES.includes(strategy)) throw new Error("Unknown routing strategy.");
  const balanced = strategy === "balanced";
  const edgeOverlap = edgeOverlapForRoutingStrategy(strategy);
  if (options.edgeOverlap !== undefined && options.edgeOverlap !== edgeOverlap)
    throw new Error(`Routing strategy ${strategy} requires edgeOverlap: ${edgeOverlap}.`);
  if (
    options.crossingPolicy !== undefined &&
    options.crossingPolicy !== (balanced ? "balanced" : "avoid")
  )
    throw new Error("Routing strategy and crossing policy conflict. Choose one routing strategy.");
  if (!balanced) return { ...options, edgeOverlap };
  if (options.connectionRouting !== undefined && options.connectionRouting !== "perpendicular")
    throw new Error("Balanced routing requires perpendicular connections.");
  if (options.resetRoutes === true)
    throw new Error("Balanced routing cannot be combined with resetRoutes: true.");
  if (options.routeEdges === false) throw new Error("Balanced routing requires routeEdges: true.");
  return {
    ...options,
    edgeOverlap,
    connectionRouting: "perpendicular",
    preserveManualRoutes: options.preserveManualRoutes ?? true,
  };
}

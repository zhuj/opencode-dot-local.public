import type { RoutingStrategy } from "../layout-routing-strategy.js";

/** Shared labels and ordering for Auto layout and View → Connections. */
export const ROUTING_STRATEGY_OPTIONS = [
  ["separate", "Separate paths (standard)"],
  ["balanced", "Balanced routes"],
  ["share-by-type", "Share near nodes by type"],
  ["share-all", "Share near nodes across types"],
] as const satisfies readonly (readonly [RoutingStrategy, string])[];

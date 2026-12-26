import type { EdgeLengthPriority } from "../contracts.js";
import type { ViewEdgeLengths } from "./layout-metrics.js";
/** Measurements describe the complete projected view, not the optimization score. */
export declare function renderViewEdgeLengths(container: HTMLDetailsElement, before: ViewEdgeLengths, after: ViewEdgeLengths, priority?: EdgeLengthPriority): void;

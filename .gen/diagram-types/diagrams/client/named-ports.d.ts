import type { GeometryElement } from "./optimistic-geometry.js";
/** Recompute from final graph geometry, including neighbors and incident edges, without routing side effects. */
export declare function updateNamedPortGeometry(root: GeometryElement): boolean;

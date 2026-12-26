import type { Bounds, LayoutDirection, Point } from "./contracts.js";
export declare const horizontalLayout: (direction: LayoutDirection) => boolean;
/** Canonical forward rank of a physical envelope, including its reverse-facing extent. */
export declare const layoutPrimary: (bounds: Bounds, direction: LayoutDirection) => number;
/** Reflect complete envelopes, not just their origins; bodies and physical ports keep their orientation. */
export declare const orientLayoutPosition: (point: Point, size: Pick<Bounds, "width" | "height">, direction: LayoutDirection) => Point;

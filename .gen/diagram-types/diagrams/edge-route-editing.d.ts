import { type ModelDocument, type Operation, type Point, type Profile } from "./contracts.js";
/**
 * Rebase terminal runs on virtual body centers (or fixed named-port anchors).
 * Interior route choices remain in place. Endpoints are clipped only when drawn;
 * a previous border intersection must never become the next editing anchor.
 */
export declare function recenterOrthogonalRoute(route: readonly Point[], source: Point, target: Point): Point[];
type RouteEdit = Extract<Operation, {
    kind: "updateEdgeOccurrence";
}>;
/**
 * Bounds-only edits share this normalization across persistence and optimistic
 * projection. Explicit routes from a layout or a rigid group move take priority.
 */
export declare function routeEditsForBoundsChanges(before: ModelDocument, after: ModelDocument, profile: Profile | undefined, operations: readonly Operation[], warnings?: string[], onAutomaticRoutingRead?: (viewId: string) => void): RouteEdit[];
/** Read-only settled-view feedback; a warning never causes an implicit style change. */
export declare function connectionSpacingWarnings(document: ModelDocument, profile: Profile, viewId: string): string[];
export {};

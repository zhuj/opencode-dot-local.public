import { type Bounds, type EdgeOccurrence, type ModelDocument, type Operation, type Point, type Profile } from "./contracts.js";
import { type SchematicRoutedEdge } from "./schematic-sharing.js";
/** Before explicit route modes, stored bend points represented an authored path. */
export declare function isAuthoredRoute(edge: EdgeOccurrence): boolean;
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
/** Shared projection of visible paths, group frames and port envelopes for review. */
export declare function settledViewGeometry(document: ModelDocument, profile: Profile, viewId: string): {
    nodes: Map<string, {
        readonly occurrence: import("./contracts.js").NodeOccurrence;
        readonly type: import("./contracts.js").NodeType;
        readonly ports: import("./port-placement.js").PlacedPort[] | undefined;
        readonly groupFrame: import("./container-presentation.js").ViewGroupFrame | undefined;
        readonly envelope: Bounds;
        readonly band: {
            readonly id: "";
            readonly order: 0;
        };
    }>;
    routes: SchematicRoutedEdge[];
    preferences: Required<import("./contracts.js").ConnectionLayoutPreferences>;
};
export {};

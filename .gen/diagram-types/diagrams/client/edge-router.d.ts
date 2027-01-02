import { Bounds, type GConnectableElement, GEdge, GLSPPolylineEdgeRouter, type GRoutableElement, GRoutingHandle, type IAnchorComputer, type Point, type ResolvedHandleMove, type RoutedPoint } from "@eclipse-glsp/client";
import type { EdgeRouting } from "../contracts.js";
import { type EdgeLabelAttachment } from "../edge-labels.js";
export declare const edgeRouting: (edge: GRoutableElement) => EdgeRouting;
export declare const usesSmoothRouting: (edge: GRoutableElement) => boolean;
interface RouteOptions {
    manual?: boolean;
    sourceOffset?: Point;
    targetOffset?: Point;
    sourceLabel?: EdgeLabelAttachment;
    targetLabel?: EdgeLabelAttachment;
}
export declare class WorkspaceEdgeRouter extends GLSPPolylineEdgeRouter {
    private readonly routes;
    private frameRoutes?;
    get kind(): string;
    protected getAnchorComputer(connectable: GConnectableElement): IAnchorComputer;
    route(edge: GRoutableElement): RoutedPoint[];
    /** Update invisible connection projections before viewport painting/caching. */
    updateLabelAnchors(root: {
        readonly children: readonly unknown[];
    }): Map<GRoutableElement, RoutedPoint[]> | undefined;
    /** One immutable route set per synchronous render; never reused after edits. */
    beginLabelFrame(root: {
        readonly children: readonly unknown[];
    }): () => void;
    /** Transitive dependencies, including annotations of annotations. */
    affectedByNodes(edges: readonly GEdge[], moving: ReadonlySet<string>): GEdge[];
    routesWithMovedNodes(edges: readonly GEdge[], moving: ReadonlySet<string>, delta: Point): Map<GEdge, RoutedPoint[]>;
    routesWithMovedLabel(edges: readonly GEdge[], edge: GEdge, movement: Point | EdgeLabelAttachment): Map<GEdge, RoutedPoint[]>;
    private labelAttachment;
    private liveLabelAttachment;
    /** A standalone draft does not participate in the graph's recursive route pass. */
    draftLabelAnchor(endpoint: GConnectableElement, toward: Point, parent: GRoutableElement["parent"]): Point | undefined;
    private labelAnchor;
    private resolvedRoutes;
    defaultBends(edge: GRoutableElement, sourceBounds?: Bounds): Point[];
    /** Virtual endpoints used for editing; the visible border points are outputs. */
    endpointCenters(edge: GRoutableElement, options?: RouteOptions): {
        source: Point;
        target: Point;
    } | undefined;
    /** Recompute both attachments for a node drag without mutating the live graph. */
    routeWithMovedNodes(edge: GRoutableElement, sourceMoved: boolean, targetMoved: boolean, delta: Point): RoutedPoint[];
    routeWithBends(edge: GRoutableElement, bends: readonly Point[], options?: RouteOptions): RoutedPoint[];
    getInnerHandlePosition(edge: GRoutableElement, route: RoutedPoint[], handle: GRoutingHandle): Point | undefined;
    applyInnerHandleMoves(edge: GRoutableElement, moves: ResolvedHandleMove[]): void;
    cleanupRoutingPoints(): void;
}
export {};

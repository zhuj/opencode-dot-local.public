import { type GModelRoot, type IGridManager } from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import type { WorkspaceEdgeRouter } from "./edge-router.js";
/** Keep the current VDOM and its real SVG in agreement, including a return to zero. */
export declare function setGeometryAttribute(node: VNode, key: string, value: string | number | undefined): void;
/**
 * Update the viewport, positions and hover classes in the rendered platform scene.
 * Every other visual input is checked before any patch; port hover retains the
 * complete-renderer fallback. A stationary pointer can enter/leave moving nodes
 * without rebuilding the entire scene for each hover feedback action.
 * Other changes fall back to GLSP's ordinary renderer. Bounds are measured only
 * when capturing a complete render; the interactive paint path never reads layout.
 */
export declare class PositionGeometryPainter {
    private readonly router;
    private readonly gridManager?;
    private readonly detailHighlights?;
    private root?;
    private complete;
    private state;
    private nodes;
    private edges;
    private hiddenEdges;
    private svg?;
    private viewport?;
    private zoom;
    private simplified;
    private fontEpoch?;
    constructor(router: WorkspaceEdgeRouter, gridManager?: IGridManager | undefined, detailHighlights?: ReadonlySet<string> | undefined);
    /** A normal GLSP/VDOM update must always see the complete original child order. */
    restore(changed?: ReadonlySet<string>): void;
    /** A synchronous export sees offscreen objects and overview-hidden labels. */
    withFullScene<T>(capture: () => T): T;
    capture(model: GModelRoot, vdom: VNode | undefined, changed?: ReadonlySet<string>): void;
    private updateVisibility;
    paint(model: GModelRoot): boolean;
}

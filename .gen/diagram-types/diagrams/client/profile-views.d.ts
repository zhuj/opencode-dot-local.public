import { type Args, type GEdge, GEdgeView, GNode, type IView, type Point, RectangularPort, type RenderingContext } from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
export declare class WorkspaceNode extends GNode {
    args?: Args;
    hasFeature(feature: symbol): boolean;
    get anchorKind(): string | undefined;
}
export declare class WorkspacePort extends RectangularPort {
    args?: Args;
}
export declare class WorkspaceNodeView implements IView {
    private readonly memoryPreviews?;
    render(node: Readonly<WorkspaceNode>, context: RenderingContext): VNode;
}
export declare class WorkspacePortView implements IView {
    render(port: Readonly<WorkspacePort>): VNode | undefined;
}
export declare class WorkspaceEdgeView extends GEdgeView {
    protected renderLine(edge: GEdge, points: Point[]): VNode;
}

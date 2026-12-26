import { type GModelElement, type Viewport, ZoomMouseListener } from "@eclipse-glsp/client";
/** Sprotty's absolute 0.001 tolerance would stop wheel zoom above our 0.0001 minimum. */
export declare class WorkspaceZoomMouseListener extends ZoomMouseListener {
    protected processZoom(viewport: Viewport, target: GModelElement, event: WheelEvent): Viewport | undefined;
}

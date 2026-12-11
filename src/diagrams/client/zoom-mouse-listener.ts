import { type GModelElement, type Viewport, ZoomMouseListener } from "@eclipse-glsp/client";
import { injectable } from "inversify";

/** Sprotty's absolute 0.001 tolerance would stop wheel zoom above our 0.0001 minimum. */
@injectable()
export class WorkspaceZoomMouseListener extends ZoomMouseListener {
  protected override processZoom(
    viewport: Viewport,
    target: GModelElement,
    event: WheelEvent,
  ): Viewport | undefined {
    const { min, max } = this.viewerOptions.zoomLimits;
    const zoom = Math.min(max, Math.max(min, viewport.zoom * this.getZoomFactor(event)));
    if (zoom === viewport.zoom) return;
    // Reuse the inherited delta-mode factor and page/canvas offset calculation.
    // Inherited wheel() also retains Alt-wheel scrolling without modification.
    const offset = this.getViewportOffset(target.root, event);
    const factor = 1 / zoom - 1 / viewport.zoom;
    return {
      zoom,
      scroll: {
        x: viewport.scroll.x - factor * offset.x,
        y: viewport.scroll.y - factor * offset.y,
      },
    };
  }
}

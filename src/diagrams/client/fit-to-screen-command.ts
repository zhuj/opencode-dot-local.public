import {
  type Bounds,
  type FitToScreenAction,
  FitToScreenCommand,
  type GModelRoot,
  TYPES,
  type Viewport,
} from "@eclipse-glsp/client";
import { inject, injectable } from "inversify";
import { visibleCanvasFit } from "./visible-canvas-fit.js";

export interface WorkspaceFitToScreenAction extends FitToScreenAction {
  obstruction?: Bounds;
}

/** A hidden or resizing canvas has no usable fit ratio; preserve its last viewport. */
@injectable()
export class WorkspaceFitToScreenCommand extends FitToScreenCommand {
  constructor(@inject(TYPES.Action) private readonly workspaceAction: WorkspaceFitToScreenAction) {
    super(workspaceAction);
  }

  override getNewViewport(bounds: Bounds, model: GModelRoot): Viewport | undefined {
    const canvas = model.canvasBounds;
    // Sprotty accepts zero-sized dimensions, then divides by a zero fit zoom.
    // Guard before that division, including transient unmeasured shell sizes.
    if (
      !(canvas.width > 0) ||
      !(canvas.height > 0) ||
      ![
        canvas.x,
        canvas.y,
        canvas.width,
        canvas.height,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
      ].every(Number.isFinite)
    )
      return;
    const viewport = this.workspaceAction.obstruction
      ? visibleCanvasFit(
          bounds,
          canvas,
          this.workspaceAction.obstruction,
          this.workspaceAction.padding,
          this.workspaceAction.maxZoom,
        )
      : super.getNewViewport(bounds, model);
    if (
      viewport &&
      viewport.zoom > 0 &&
      [viewport.zoom, viewport.scroll.x, viewport.scroll.y].every(Number.isFinite)
    )
      return viewport;
    return;
  }
}

import { type Bounds, type FitToScreenAction, FitToScreenCommand, type GModelRoot, type Viewport } from "@eclipse-glsp/client";
export interface WorkspaceFitToScreenAction extends FitToScreenAction {
    obstruction?: Bounds;
}
/** A hidden or resizing canvas has no usable fit ratio; preserve its last viewport. */
export declare class WorkspaceFitToScreenCommand extends FitToScreenCommand {
    private readonly workspaceAction;
    constructor(workspaceAction: WorkspaceFitToScreenAction);
    getNewViewport(bounds: Bounds, model: GModelRoot): Viewport | undefined;
}

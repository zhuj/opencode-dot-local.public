import type { Action, DirtyStateChangeReason, LayoutOperation } from "@eclipse-glsp/protocol";
import { ModelSubmissionHandler } from "@eclipse-glsp/server";
/** Full initial/resync model; negotiated ordinary updates only carry changed children. */
export declare class IncrementalModelSubmission extends ModelSubmissionHandler {
    private state;
    private baseline?;
    submitModelDirectly(reason?: DirtyStateChangeReason, layout?: LayoutOperation): Promise<Action[]>;
}

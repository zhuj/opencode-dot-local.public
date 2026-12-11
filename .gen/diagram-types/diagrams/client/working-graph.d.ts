import type { GModelRootSchema } from "@eclipse-glsp/protocol";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type { OptimisticWorkingState } from "./optimistic-edits.js";
/** The same notation projection as the server, with browser-only sync marks.
 * Unchanged schema children retain identity so the renderer can patch just the
 * changed objects instead of reconstructing the entire graph on every edit. */
export declare class WorkingGraph {
    private readonly viewId;
    private readonly projection;
    private readonly schemas;
    private readonly marked;
    private revision;
    private base?;
    constructor(viewId: string);
    project(snapshot: ModelSnapshot, profile: Profile, state?: Pick<OptimisticWorkingState, "generation" | "marks">): GModelRootSchema;
    private schema;
}

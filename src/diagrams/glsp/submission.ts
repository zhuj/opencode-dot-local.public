import type {
  Action,
  DirtyStateChangeReason,
  GModelRootSchema,
  LayoutOperation,
} from "@eclipse-glsp/protocol";
import { ModelSubmissionHandler } from "@eclipse-glsp/server";
import { inject, injectable } from "inversify";
import { createGraphDelta } from "../graph-delta.js";
import { DiagramState } from "./model.js";

/** Full initial/resync model; negotiated ordinary updates only carry changed children. */
@injectable()
export class IncrementalModelSubmission extends ModelSubmissionHandler {
  @inject(DiagramState) private state!: DiagramState;
  private baseline?: GModelRootSchema;

  override async submitModelDirectly(
    reason?: DirtyStateChangeReason,
    layout?: LayoutOperation,
  ): Promise<Action[]> {
    const actions = await super.submitModelDirectly(reason, layout);
    return actions.map((action) => {
      if (action.kind !== "setModel" && action.kind !== "updateModel") return action;
      const next = (action as Action & { newRoot: GModelRootSchema }).newRoot;
      if (!next) return action;
      const previous = this.baseline;
      this.baseline = next;
      if (action.kind !== "updateModel" || this.state.get("compactUpdates") !== true) return action;
      return createGraphDelta(previous, next) ?? action;
    });
  }
}

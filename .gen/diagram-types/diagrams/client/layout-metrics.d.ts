import type { DiagramDisplayOptions, ModelDocument, Profile } from "../contracts.js";
import { type EdgeLengthSummary } from "../layered-layout/metrics.js";
export interface ViewEdgeLengths {
    summary: EdgeLengthSummary;
    labels: Record<string, string>;
}
/** Measure every visible occurrence, without thumbnail truncation or movable-node filtering. */
export declare function measureViewEdgeLengths(model: ModelDocument, profile: Profile, viewId: string, display?: DiagramDisplayOptions): ViewEdgeLengths;

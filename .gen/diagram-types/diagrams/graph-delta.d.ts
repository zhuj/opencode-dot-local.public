import type { GModelElementSchema, GModelRootSchema } from "@eclipse-glsp/protocol";
export declare const GRAPH_DELTA_KIND = "platformGraphDelta";
export interface GraphDelta {
    kind: typeof GRAPH_DELTA_KIND;
    version: 1;
    baseId: string;
    baseRevision: number;
    baseChecksum?: string;
    root: Omit<GModelRootSchema, "children">;
    removed: string[];
    changed: {
        index: number;
        element: GModelElementSchema;
    }[];
    /** Only relative reorders need this; ordinary insertion carries its index. */
    order?: string[];
}
export declare function createGraphDelta(before: GModelRootSchema | undefined, next: GModelRootSchema): GraphDelta | undefined;
/** Pure reconstruction used by protocol regression tests and non-rendering consumers. */
export declare function applyGraphDelta(before: GModelRootSchema, delta: GraphDelta): GModelRootSchema | undefined;

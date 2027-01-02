import { type GraphQueryRequest, type GraphQueryResult, type GraphQuerySnapshot } from "./graph-query.js";
export declare function queryDigest(value: string | Uint8Array): Promise<string>;
export interface JqEvaluator {
    run(snapshot: GraphQuerySnapshot, request: GraphQueryRequest, queryId: string): Promise<GraphQueryResult>;
    readonly poisoned: boolean;
}
/** Only load inside a disposable worker. The public runner supplies deadlines and cancellation. */
export declare function createJqEvaluator(wasmBytes: ArrayBuffer): Promise<JqEvaluator>;

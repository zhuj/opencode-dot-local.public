import { type ModelDocument, type Profile, type ViewSourceSelection } from "./contracts.js";
import { type GraphQueryRequest, type GraphQueryResult, type GraphQuerySnapshot } from "./graph-query.js";
export interface ViewQueryRunner {
    run(snapshot: GraphQuerySnapshot, request: GraphQueryRequest, options?: {
        signal?: AbortSignal;
        timeoutMs?: number;
    }): Promise<GraphQueryResult>;
    dispose(): void;
}
/** Query workers run here, after the source observation lease has been released. */
export declare function evaluateViewSourceSelections(document: ModelDocument, profile: Profile, viewIds: readonly string[], runner: ViewQueryRunner, context: {
    now: number;
}, signal?: AbortSignal): Promise<Map<string, ViewSourceSelection>>;

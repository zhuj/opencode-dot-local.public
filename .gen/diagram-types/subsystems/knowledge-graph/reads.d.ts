import type { ObjectFacade } from "../../lib/types.ts";
import { type OpenNodesRequest, type ReadGraphRequest, type SearchNodesRequest } from "./requests.ts";
import { type GraphEdge, type GraphEntity, type GraphResult } from "./source.ts";
export declare const GRAPH_OUTPUT_MAX_BYTES: number;
export declare const NATIVE_RELATION_PREFIX = "native:";
export interface GraphView {
    readonly entities: readonly GraphEntity[];
    readonly relations: readonly GraphEdge[];
}
export declare function readGraph(facade: ObjectFacade, args: ReadGraphRequest, signal?: AbortSignal): Promise<GraphResult<GraphView>>;
export declare function searchNodes(facade: ObjectFacade, args: SearchNodesRequest, signal?: AbortSignal): Promise<GraphResult<GraphView>>;
export declare function openNodes(facade: ObjectFacade, args: OpenNodesRequest, signal?: AbortSignal): Promise<GraphResult<GraphView>>;

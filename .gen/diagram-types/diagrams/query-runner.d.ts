import { type Diagnostic } from "./contracts.js";
import { type GraphQueryRequest, type GraphQueryResult, type GraphQuerySnapshot } from "./graph-query.js";
export type QueryStage = "queued" | "loading" | "evaluating";
export interface GraphQueryWorkerRequest {
    id: number;
    queryId: string;
    snapshot: GraphQuerySnapshot;
    request: GraphQueryRequest;
}
export type GraphQueryWorkerResponse = {
    id: number;
    stage: QueryStage;
} | {
    id: number;
    result: GraphQueryResult;
} | {
    id: number;
    error: {
        code: string;
        message: string;
        status: number;
        details: Diagnostic[];
        fatal?: boolean;
        queryId?: string;
    };
};
export interface QueryWorkerPort {
    postMessage(value: GraphQueryWorkerRequest): void;
    terminate(): void;
    onmessage: ((event: MessageEvent<GraphQueryWorkerResponse>) => void) | null;
    onerror: ((event: ErrorEvent) => void) | null;
    onmessageerror: ((event: MessageEvent<unknown>) => void) | null;
    ref?(): void;
    unref?(): void;
}
export interface QueryRunOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
    onProgress?(stage: QueryStage): void;
}
export interface QueryRunner {
    run(snapshot: GraphQuerySnapshot, request: GraphQueryRequest, options?: QueryRunOptions): Promise<GraphQueryResult>;
    dispose(): void;
}
export interface QueryRunnerOptions {
    workerFactory?(): QueryWorkerPort;
    workerUrl?: string | URL;
    timeoutMs?: number;
}
/** One bounded queue per owner; only the worker executes jq. Aborts terminate running Wasm immediately. */
export declare function createQueryRunner(configuration?: QueryRunnerOptions): QueryRunner;

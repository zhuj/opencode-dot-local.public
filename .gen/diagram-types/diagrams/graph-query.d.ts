import { z } from "zod";
import { type JsonValue, type ModelDocument, type ObjectMetadata, type Profile, type ViewFilter, type ViewSource } from "./contracts.js";
export declare const graphQueryEngine: {
    readonly language: "jq";
    readonly version: "1.8.2";
    readonly packageVersion: "3.0.0-jq-1.8.2";
    readonly contractVersion: 1;
    readonly wasmSha256: "27d493c06601e9cbc7112ef4198ee71a0dc3e9c9a4a1754e73888841da6c450a";
};
export declare const graphQueryLimits: {
    readonly expressionCharacters: 1048576;
    readonly sourceExpressionCharacters: 65536;
    readonly inputBytes: number;
    readonly outputBytes: number;
    readonly diagnosticBytes: number;
    readonly results: 250000;
    readonly memoryBytes: number;
    readonly timeoutMs: 15000;
    readonly maximumTimeoutMs: 60000;
    readonly queue: 16;
};
export declare const graphQueryRequestSchema: z.ZodObject<{
    expression: z.ZodString;
    resultKind: z.ZodOptional<z.ZodEnum<{
        json: "json";
        selection: "selection";
    }>>;
    parameters: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>>;
    language: z.ZodOptional<z.ZodLiteral<"jq">>;
    outputFormat: z.ZodOptional<z.ZodEnum<{
        json: "json";
        yaml: "yaml";
    }>>;
    context: z.ZodOptional<z.ZodObject<{
        now: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export interface GraphQueryRequest {
    expression: string;
    resultKind?: "selection" | "json";
    parameters?: ObjectMetadata;
    language?: "jq";
    outputFormat?: "json" | "yaml";
    context?: {
        now: number;
    };
}
export interface GraphQueryObject {
    id: string;
    kind: "node" | "edge";
    type: string;
    title: string;
    label: string;
    subsystem: string;
    properties: ObjectMetadata;
    metadata: ObjectMetadata;
    tags: Record<string, string>;
    flex: JsonValue[];
    /** Values and key names that quick text search examines, without changing stored attributes. */
    text: string[];
    source: {
        systemId: string;
        kind?: string;
    };
    [key: string]: JsonValue | undefined;
}
export interface GraphQueryNode extends GraphQueryObject {
    kind: "node";
}
export interface GraphQueryEdge extends GraphQueryObject {
    kind: "edge";
    sourceId: string;
    targetId: string;
    sourcePortId?: string;
    targetPortId?: string;
}
export interface GraphQuerySnapshot {
    contractVersion: 1;
    model: {
        id: string;
        name: string;
        revision: number;
    };
    scope: {
        kind: "model" | "view";
        viewId?: string;
    };
    context: {
        now: number;
    };
    nodes: GraphQueryNode[];
    edges: GraphQueryEdge[];
    flexCardTypes?: ObjectMetadata;
}
export interface GraphQuerySelection {
    /** Explicit semantic matches. Endpoints added for display are reported separately. */
    nodeIds: string[];
    edgeIds: string[];
    contextNodeIds: string[];
}
export interface GraphQueryDiagnostics {
    queryId: string;
    engine: typeof graphQueryEngine;
    inputChecksum: string;
    queryHash: string;
    durationMs: number;
    outputBytes: number;
    resultCount: number;
    nodeCount: number;
    edgeCount: number;
    context: {
        now: number;
    };
    warnings: string[];
}
export interface GraphQueryResult {
    selection?: GraphQuerySelection;
    values?: JsonValue[];
    formatted?: string;
    diagnostics: GraphQueryDiagnostics;
}
/** Search uses this projection on both sides. View geometry and previous filter results never enter it. */
export declare function createGraphQuerySnapshot(document: ModelDocument, profile: Profile, viewId?: string, context?: {
    now: number;
}): GraphQuerySnapshot;
/** Produces an object predicate; jq, including its regex implementation, does every comparison. */
export declare function compileViewFilter(filter: ViewFilter): string;
export declare function compileViewSourceBody(source: ViewSource): string;
export declare function compileViewSource(profile: Profile, source: ViewSource): string;
export interface CompileViewSourcesOptions {
    quick?: {
        text?: string;
        type?: string;
        kind?: "node" | "edge";
    };
    empty?: "all" | "none";
}
/** Each independent source computes its edges before union; never induce edges across source boundaries. */
export declare function compileViewSources(profile: Profile, sources: readonly ViewSource[], options?: CompileViewSourcesOptions): string;
/** Reject foreign IDs, normalize sets, and account separately for endpoint context. */
export declare function validateGraphSelection(values: readonly JsonValue[], snapshot: GraphQuerySnapshot): GraphQuerySelection;

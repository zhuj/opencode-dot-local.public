import { z } from "zod";
import { type GraphQueryRequest } from "../graph-query.js";
import type { ModelService } from "../service.js";
import { type ExportSource, type MermaidExportRequest } from "./contracts.js";
export declare const mermaidServiceRequestSchema: z.ZodObject<{
    representation: z.ZodOptional<z.ZodEnum<{
        auto: "auto";
        class: "class";
        er: "er";
        flowchart: "flowchart";
        gantt: "gantt";
        kanban: "kanban";
        mindmap: "mindmap";
        sequence: "sequence";
        swimlane: "swimlane";
        "use-case": "use-case";
    }>>;
    targetProfileId: z.ZodOptional<z.ZodEnum<{
        "local-12.4.1": "local-12.4.1";
        portable: "portable";
    }>>;
    snapshot: z.ZodOptional<z.ZodEnum<{
        confirmed: "confirmed";
        working: "working";
    }>>;
    references: z.ZodOptional<z.ZodEnum<{
        cards: "cards";
        "document-sections": "document-sections";
        "graph-preview-once": "graph-preview-once";
    }>>;
    fidelity: z.ZodOptional<z.ZodEnum<{
        "annotated-projection": "annotated-projection";
        "require-supported-semantics": "require-supported-semantics";
    }>>;
    package: z.ZodOptional<z.ZodEnum<{
        bundle: "bundle";
        markdown: "markdown";
        mmd: "mmd";
    }>>;
    direction: z.ZodOptional<z.ZodEnum<{
        BT: "BT";
        LR: "LR";
        RL: "RL";
        TB: "TB";
    }>>;
    occurrences: z.ZodOptional<z.ZodEnum<{
        canonical: "canonical";
        preserve: "preserve";
    }>>;
    laneBy: z.ZodOptional<z.ZodEnum<{
        lane: "lane";
        pool: "pool";
        status: "status";
        team: "team";
    }>>;
    lanes: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        nodeIds: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>>;
    includeProperties: z.ZodOptional<z.ZodBoolean>;
    includeEvidence: z.ZodOptional<z.ZodBoolean>;
    includeSourceData: z.ZodOptional<z.ZodBoolean>;
    includeOwnedMembers: z.ZodOptional<z.ZodBoolean>;
    limits: z.ZodOptional<z.ZodObject<{
        nodes: z.ZodOptional<z.ZodNumber>;
        edges: z.ZodOptional<z.ZodNumber>;
        bytes: z.ZodOptional<z.ZodNumber>;
        diagrams: z.ZodOptional<z.ZodNumber>;
        referenceDepth: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    source: z.ZodUnion<readonly [z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"model">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"view">;
        viewId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"visible-view">;
        viewId: z.ZodString;
        nodeIds: z.ZodArray<z.ZodString>;
        edgeIds: z.ZodArray<z.ZodString>;
        filter: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"selection">;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        edgeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        viewId: z.ZodOptional<z.ZodString>;
        occurrenceIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"object">;
        objectId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"relationship">;
        relationshipId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"query-result">;
        nodeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        edgeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        values: z.ZodOptional<z.ZodArray<z.ZodUnknown>>;
        query: z.ZodOptional<z.ZodString>;
        parameters: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        complete: z.ZodOptional<z.ZodBoolean>;
        observationChecksum: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"native-family">;
        systemId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"estimation">;
        rootId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"planning">;
        scopeId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>], "kind">, z.ZodObject<{
        expression: z.ZodString;
        resultKind: z.ZodOptional<z.ZodEnum<{
            json: "json";
            selection: "selection";
        }>>;
        parameters: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("../contracts.js").ObjectMetadata, unknown>>>;
        language: z.ZodOptional<z.ZodLiteral<"jq">>;
        outputFormat: z.ZodOptional<z.ZodEnum<{
            json: "json";
            yaml: "yaml";
        }>>;
        context: z.ZodOptional<z.ZodObject<{
            now: z.ZodNumber;
        }, z.core.$strict>>;
        kind: z.ZodLiteral<"query">;
        viewId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>]>;
}, z.core.$strict>;
export type MermaidServiceRequest = Omit<MermaidExportRequest, "source"> & {
    source: ExportSource | (GraphQueryRequest & {
        kind: "query";
        viewId?: string;
    });
};
export declare const mermaidCapabilities: () => {
    schema: string;
    readOnly: boolean;
    targets: ("class" | "er" | "flowchart" | "gantt" | "kanban" | "mindmap" | "sequence" | "swimlane" | "use-case")[];
    profiles: readonly import("./contracts.js").MermaidTargetProfile[];
    limits: {
        nodes: number;
        edges: number;
        bytes: number;
        diagrams: number;
        referenceDepth: number;
    };
    supportedScopes: string[];
    verification: {
        server: string;
        browser: string;
    };
};
/** Host resolution only. All syntax/identity logic lives in the same pure compiler used by the client. */
export declare function exportModelMermaid(service: Pick<ModelService, "getModel" | "getModelProfile" | "queryModel">, modelId: string, value: unknown, options?: {
    signal?: AbortSignal;
}): Promise<import("./contracts.js").MermaidExportResult>;

import { z } from "zod";
import type { EdgeType, ModelDocument, NodeType, Profile } from "./contracts.js";
export declare const SCHEMA_VIEW_ID = "schema-overview";
export declare const schemaOverviewOptionsSchema: z.ZodObject<{
    systemIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    typeIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    text: z.ZodOptional<z.ZodString>;
    includeUniversal: z.ZodDefault<z.ZodBoolean>;
    nodeLimit: z.ZodDefault<z.ZodNumber>;
    edgeLimit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>;
export type SchemaOverviewOptions = z.input<typeof schemaOverviewOptionsSchema>;
export interface SchemaTypeNode {
    id: string;
    typeId: string;
    definition: NodeType;
}
export interface SchemaTypeEdge {
    id: string;
    typeId: string;
    sourceId: string;
    targetId: string;
    sourcePortId?: string;
    targetPortId?: string;
    definition: EdgeType;
    sameType: boolean;
    instanceSelfAllowed: boolean;
}
export interface SchemaOverview {
    kind: "schema";
    readOnly: true;
    nodes: SchemaTypeNode[];
    edges: SchemaTypeEdge[];
    nodeCount: number;
    edgeCount: number;
    truncated: boolean;
    warnings: string[];
}
/** A type graph, deliberately separate from model objects and instance validation. */
export declare function buildSchemaOverview(profile: Profile, input?: SchemaOverviewOptions): SchemaOverview;
/** An in-memory adapter for the shared renderer/planner. Never store or apply it as a model. */
export declare function schemaPreviewDocument(schema: SchemaOverview, profile: Profile): ModelDocument;

import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { SemanticService, type SemanticServiceOptions } from "./semantic-service.ts";
export declare const SemanticCatalogRequestSchema: Schema.Struct<{
    readonly modelId: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly kind: Schema.optionalKey<Schema.Literals<readonly ["all", "types", "predicates", "subsystems"]>>;
    readonly query: Schema.optionalKey<Schema.String>;
}>;
export declare const SemanticResolveRequestSchema: Schema.Struct<{
    readonly modelId: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly reference: Schema.String;
}>;
export declare const SemanticQueryRequestSchema: Schema.Struct<{
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly modelId: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly subject: Schema.optionalKey<Schema.String>;
    readonly predicate: Schema.optionalKey<Schema.String>;
    readonly object: Schema.optionalKey<Schema.String>;
    readonly includeLiterals: Schema.optionalKey<Schema.Boolean>;
    readonly includeDerived: Schema.optionalKey<Schema.Boolean>;
    readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["current", "all", "proposed", "accepted", "disputed", "superseded", "retracted", "unreviewed"]>>;
}>;
export declare const SemanticExplainRequestSchema: Schema.Struct<{
    readonly modelId: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly statementId: Schema.String;
}>;
export declare const SemanticValidateRequestSchema: Schema.Struct<{
    modelId: Schema.optionalKey<Schema.String>;
    maxBytes: Schema.optionalKey<Schema.Int>;
    maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const SemanticExportRequestSchema: Schema.Struct<{
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly modelId: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly subject: Schema.optionalKey<Schema.String>;
    readonly predicate: Schema.optionalKey<Schema.String>;
    readonly object: Schema.optionalKey<Schema.String>;
    readonly includeLiterals: Schema.optionalKey<Schema.Boolean>;
    readonly includeDerived: Schema.optionalKey<Schema.Boolean>;
    readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["current", "all", "proposed", "accepted", "disputed", "superseded", "retracted", "unreviewed"]>>;
    readonly format: Schema.Literals<readonly ["jsonld", "shacl"]>;
    readonly namespace: Schema.String;
}>;
export declare const SemanticEnvelopeSchema: Schema.Struct<{
    readonly schemaVersion: Schema.Literal<1>;
    readonly data: Schema.$Record<Schema.String, Schema.Unknown>;
    readonly coverage: Schema.Struct<{
        readonly scope: Schema.Literals<readonly ["native", "model", "catalog"]>;
        readonly complete: Schema.Boolean;
        readonly truncated: Schema.Boolean;
        readonly inspected: Schema.Number;
        readonly returned: Schema.Number;
        readonly issues: Schema.$Array<Schema.Struct<{
            readonly code: Schema.String;
            readonly message: Schema.String;
            readonly severity: Schema.Literals<readonly ["warning", "error"]>;
            readonly reference: Schema.optionalKey<Schema.String>;
            readonly statementId: Schema.optionalKey<Schema.String>;
        }>>;
        readonly observedAt: Schema.String;
        readonly modelId: Schema.optionalKey<Schema.String>;
        readonly nextOffset: Schema.optionalKey<Schema.Number>;
        readonly sourceRead: Schema.optionalKey<Schema.Literals<readonly ["snapshot", "direct", "catalog"]>>;
        readonly maxScan: Schema.optionalKey<Schema.Number>;
        readonly maxBytes: Schema.optionalKey<Schema.Number>;
        readonly observationRevision: Schema.optionalKey<Schema.String>;
        readonly schemaDigest: Schema.optionalKey<Schema.String>;
        readonly consistency: Schema.optionalKey<Schema.Literal<"non-transactional">>;
        readonly workspaceNamespace: Schema.optionalKey<Schema.String>;
    }>;
}>;
export declare const SEMANTIC_TOOL_NAMES: readonly ["semantic_catalog", "semantic_resolve", "semantic_query", "semantic_explain", "semantic_validate", "semantic_export"];
export declare function registerSemanticTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions & SemanticServiceOptions): SemanticService;

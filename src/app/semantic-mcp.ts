import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import { FrameworkError } from "../lib/errors.ts";
import { effectMcpSchema } from "../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { registerExternalGraphResolver } from "../subsystems/knowledge-graph/source.ts";
import { objectReference } from "../subsystems/object-references.ts";
import { SEMANTIC_NAMESPACE_PATTERN } from "../subsystems/semantics/export.ts";
import { SemanticService, type SemanticServiceOptions } from "./semantic-service.ts";

const boundedText = (maximum: number) =>
  Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(maximum));
const modelId = Schema.optionalKey(boundedText(96));
const maxBytes = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1024 * 1024 })),
);
const page = {
  modelId,
  maxBytes,
  offset: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 }))),
};
const scan = {
  modelId,
  maxBytes,
  maxScan: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50_000 }))),
};
const filters = {
  subject: Schema.optionalKey(boundedText(4096)),
  predicate: Schema.optionalKey(boundedText(2048)),
  object: Schema.optionalKey(boundedText(4096)),
  includeLiterals: Schema.optionalKey(Schema.Boolean),
  includeDerived: Schema.optionalKey(Schema.Boolean),
  reviewState: Schema.optionalKey(
    Schema.Literals([
      "current",
      "all",
      "proposed",
      "accepted",
      "disputed",
      "superseded",
      "retracted",
      "unreviewed",
    ]),
  ),
};
export const SemanticCatalogRequestSchema = Schema.Struct({
  ...page,
  kind: Schema.optionalKey(Schema.Literals(["all", "types", "predicates", "subsystems"])),
  query: Schema.optionalKey(boundedText(200)),
});
export const SemanticResolveRequestSchema = Schema.Struct({
  modelId,
  maxBytes,
  reference: boundedText(4096),
});
export const SemanticQueryRequestSchema = Schema.Struct({ ...page, ...scan, ...filters });
export const SemanticExplainRequestSchema = Schema.Struct({
  ...scan,
  statementId: boundedText(32_768),
});
export const SemanticValidateRequestSchema = Schema.Struct(scan);
export const SemanticExportRequestSchema = Schema.Struct({
  ...page,
  ...scan,
  ...filters,
  format: Schema.Literals(["jsonld", "shacl"]),
  namespace: boundedText(2048).check(Schema.isPattern(SEMANTIC_NAMESPACE_PATTERN)),
});
export const SemanticEnvelopeSchema = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  data: Schema.Record(Schema.String, Schema.Unknown),
  coverage: Schema.Struct({
    scope: Schema.Literals(["native", "model", "catalog"]),
    complete: Schema.Boolean,
    truncated: Schema.Boolean,
    inspected: Schema.Number,
    returned: Schema.Number,
    issues: Schema.Array(
      Schema.Struct({
        code: Schema.String,
        message: Schema.String,
        severity: Schema.Literals(["warning", "error"]),
        reference: Schema.optionalKey(Schema.String),
        statementId: Schema.optionalKey(Schema.String),
      }),
    ),
    observedAt: Schema.String,
    modelId: Schema.optionalKey(Schema.String),
    nextOffset: Schema.optionalKey(Schema.Number),
    sourceRead: Schema.optionalKey(Schema.Literals(["snapshot", "direct", "catalog"])),
    maxScan: Schema.optionalKey(Schema.Number),
    maxBytes: Schema.optionalKey(Schema.Number),
    observationRevision: Schema.optionalKey(Schema.String),
    schemaDigest: Schema.optionalKey(Schema.String),
    consistency: Schema.optionalKey(Schema.Literal("non-transactional")),
    workspaceNamespace: Schema.optionalKey(Schema.String),
  }),
});
export const SEMANTIC_TOOL_NAMES = [
  "semantic_catalog",
  "semantic_resolve",
  "semantic_query",
  "semantic_explain",
  "semantic_validate",
  "semantic_export",
] as const;

export function registerSemanticTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & SemanticServiceOptions = {},
): SemanticService {
  const service = new SemanticService(facade, options);
  const { input, toolResult } = createMcpToolContext(facade, options);
  if (options.objects)
    registerExternalGraphResolver(facade, async (references, signal) => {
      const targets: import("../subsystems/knowledge-graph/source.ts").ExternalGraphTarget[] = [],
        issues: { code: string; source: { type: string; id: string } }[] = [];
      for (const ref of references) {
        signal?.throwIfAborted();
        const resolved = await service.resolve({ reference: objectReference(ref) }, signal);
        const value = resolved.data.object;
        if (value && resolved.coverage.complete)
          targets.push({
            ...ref,
            label: value.label,
            path: value.origin.path ?? "",
            checksum: value.origin.checksum ?? "",
          });
        else
          issues.push({
            code: resolved.coverage.issues[0]?.code ?? "GRAPH_TARGET_UNRESOLVED",
            source: ref,
          });
      }
      return { targets, issues };
    });
  function register<S extends Schema.ConstraintDecoder<object>>(
    name: string,
    description: string,
    schema: S,
    run: (args: S["Type"], signal?: AbortSignal) => Promise<object>,
  ) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: input.schema(schema),
        outputSchema: effectMcpSchema(SemanticEnvelopeSchema),
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      (args, context) =>
        toolResult(args, async () => {
          try {
            return { ...(await run(args, context.mcpReq.signal)) };
          } catch (error) {
            if (error instanceof DomainError)
              throw new FrameworkError(error.code, error.message, { retryAutomatically: false });
            throw error;
          }
        }),
    );
  }
  register(
    "semantic_catalog",
    "Discover a bounded semantic catalog of source types, stable predicates and subsystem manifests. Native schemas/codecs remain authoritative. modelId explicitly includes the model's composed vocabulary.",
    SemanticCatalogRequestSchema,
    (args, signal) => service.catalog(args, signal),
  );
  register(
    "semantic_resolve",
    "Resolve one canonical dot-local object URI to its semantic identity, owner and source checksum. Domain reads require the source adapter; modelId selects an explicit model scope. No inference or mutation.",
    SemanticResolveRequestSchema,
    (args, signal) => service.resolve(args, signal),
  );
  register(
    "semantic_query",
    "Query scoped subject–predicate–object claims. Default reviewState=current excludes superseded/retracted; includeDerived=false excludes inferred claims. Explicit states do not establish truth. maxScan bounds projection over an owner snapshot, not its I/O; maxBytes bounds the structured envelope, excluding the duplicate MCP text copy. Whole statements retain qualifiers/evidence. Without modelId reads native sources and referenced external identities.",
    SemanticQueryRequestSchema,
    (args, signal) => service.query(args, signal),
  );
  register(
    "semantic_explain",
    "Explain a projected statement's source field, owner, checksum, annotation and predicate descriptor. This does not infer facts or establish acceptance.",
    SemanticExplainRequestSchema,
    (args, signal) => service.explain(args, signal),
  );
  register(
    "semantic_validate",
    "Check source completeness and canonical assertion endpoints in a bounded selected scope. Returns true/false/null validity with diagnostics; does not perform OWL inference or replace domain lifecycle validation.",
    SemanticValidateRequestSchema,
    (args, signal) => service.validate(args, signal),
  );
  register(
    "semantic_export",
    "Export a bounded read-only JSON-LD 1.1 assertion-record document or supported SHACL shapes. Required namespace is the caller's absolute workspace HTTP(S)/urn IRI, without fragment. Claims remain explicit reified records; this does not promote proposed/qualified claims to timeless triples or execute inference/SHACL. JSON-LD uses query filters; SHACL pages type definitions. maxBytes covers the structured envelope, excluding its duplicate MCP text copy.",
    SemanticExportRequestSchema,
    (args, signal) => service.export(args, signal),
  );
  return service;
}

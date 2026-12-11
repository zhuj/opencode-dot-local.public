import { Schema } from "effect";
import { DomainError, type ViewSource } from "./contracts.js";
import { graphQueryLimits, graphQueryRequestSchema } from "./graph-query.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  expectedRevision,
  identifier,
  model,
  pageInfo,
  pagination,
  paging,
  record,
  records,
  revision,
  revisionOf,
  viewId,
} from "./mcp-schemas.ts";
import { parseInput } from "./profiles.js";

const maxBytes = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1048576 })),
);

export function registerDiagramQueries({ register, diagram, readModel }: DiagramToolContext): void {
  register({
    name: "diagram_get_query_schema",
    description:
      "Discover the shared jq engine version/hash and limits, exact request and versioned graph input schemas, selection semantics, saved source-rule schema, examples, composed profile type IDs, and the current model flex-card registry. Card definitions are paginated whole; cardOffset/cardLimit select a page. A response budget never truncates a schema. Run this before authoring a new graph query.",
    request: Schema.Struct({
      ...model,
      cardOffset: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 128 })),
      ),
      cardLimit: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 128 })),
      ),
      maxBytes,
    }),
    output: Schema.Struct({
      ...revision,
      engine: record,
      limits: record,
      requestSchema: record,
      inputSchema: record,
      sourceRulesSchema: record,
      selectionSchema: record,
      semantics: record,
      examples: records,
      profile: record,
      cardTypeNames: Schema.Array(Schema.String),
      flexCardTypes: record,
      cardTypesPage: record,
    }),
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ modelId, maxBytes: _maxBytes, ...options }) {
      return { ...(await (await diagram()).querySchema(modelId, options)) };
    },
  });
  register({
    name: "diagram_query",
    description:
      "Run the shared jq engine against the canonical model graph or one view. Read-only: no layout or membership writes. selection returns semantic node/edge IDs and separate endpoint context; json returns arbitrary JSON values. Parameters are JSON. Diagnostics identify the pinned engine, input checksum, query hash, limits and fixed clock context. The editor uses the same projection and engine.",
    request: Schema.Struct({
      ...model,
      viewId: Schema.optionalKey(viewId),
      expression: Schema.String.check(
        Schema.isMinLength(1),
        Schema.isMaxLength(graphQueryLimits.expressionCharacters),
      ),
      resultKind: Schema.optionalKey(Schema.Literals(["selection", "json"])),
      parameters: Schema.optionalKey(Schema.JsonObject),
      language: Schema.optionalKey(Schema.Literal("jq")),
      outputFormat: Schema.optionalKey(Schema.Literals(["json", "yaml"])),
      context: Schema.optionalKey(Schema.Struct({ now: Schema.Finite })),
      maxBytes,
    }),
    output: Schema.Struct({
      ...revision,
      selection: Schema.optionalKey(record),
      values: Schema.optionalKey(Schema.Array(Schema.Unknown)),
      formatted: Schema.optionalKey(Schema.String),
      diagnostics: record,
    }),
    budget: (args) => ({
      maxBytes: args.maxBytes ?? 32768,
      arrays: [
        ["values"],
        ["selection", "edgeIds"],
        ["selection", "contextNodeIds"],
        ["selection", "nodeIds"],
      ],
    }),
    async run({ modelId, viewId, maxBytes: _maxBytes, ...request }, context) {
      return {
        ...(await (
          await diagram()
        ).queryModel(
          modelId,
          parseInput(
            graphQueryRequestSchema,
            request,
            "QUERY_INVALID",
            "The query request is invalid",
          ),
          viewId,
          context,
        )),
      };
    },
  });
  register({
    name: "diagram_get_view_sources",
    description:
      "Read persisted source rules for an ordinary view. Sources are independent and union their selected graph; rules in one builder stage intersect. Pages contain complete source definitions. A response budget never cuts a source definition apart.",
    request: Schema.Struct({ ...model, viewId: identifier, ...paging(32), maxBytes }),
    output: Schema.Struct({
      ...revision,
      viewId: identifier,
      sources: records,
      generated: record,
      ...pagination,
    }),
    budget: (args) => ({ maxBytes: args.maxBytes ?? 65536, arrays: [] }),
    async run({ modelId, viewId, offset = 0, limit = 1 }) {
      const { snapshot, document } = await readModel(modelId);
      const view = Object.hasOwn(document.views, viewId) ? document.views[viewId] : undefined;
      if (!view)
        throw new DomainError(
          "view_not_found",
          "The requested ordinary view was not found.",
          [],
          404,
        );
      const sources = view.sources ?? [];
      return {
        ...revisionOf(snapshot),
        viewId,
        sources: sources.slice(offset, offset + limit),
        generated: {
          nodeCount: view.sourceMembership?.nodeIds.length ?? 0,
          edgeCount: view.sourceMembership?.edgeIds.length ?? 0,
        },
        ...pageInfo(sources.length, offset, limit),
      };
    },
  });
  register({
    name: "diagram_set_view_sources",
    mode: "write",
    description:
      "Replace an ordinary view's persisted source rules and recalculate generated membership atomically. Use revision/checksum from the original snapshot; stale writes fail without overwriting. Query evaluation runs outside storage locks. Manual members and surviving geometry remain. Use diagram_get_operation_schema kind:setViewSources for the exact source schema, and diagram_preview_changes for a durable prepared review when desired.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      viewId: identifier,
      sources: Schema.Array(Schema.JsonObject).check(Schema.isMaxLength(32)),
    }),
    output: Schema.Struct({ ...revision, viewId: identifier, counts: record }),
    async run({ modelId, viewId, sources, ...guards }, context) {
      const snapshot = await (await diagram()).setViewSources(
        modelId,
        viewId,
        { ...guards, sources: sources as unknown as ViewSource[] },
        context,
      );
      const view = snapshot.document.views[viewId];
      return {
        ...revisionOf(snapshot),
        viewId,
        counts: {
          sources: view.sources?.length ?? 0,
          nodes: Object.keys(view.nodes).length,
          edges: Object.keys(view.edges).length,
        },
      };
    },
  });
  register({
    name: "diagram_refresh_view_sources",
    mode: "write",
    description:
      "Recalculate only the requested view's saved source membership from the latest persisted model. viewId is required; concurrent requests coalesce only for the same model and view. Other views are not evaluated or refreshed. @all has no saved source membership and is a no-op. Derived-only work can re-evaluate after a precommit conflict; it never retries an old user edit. An identical result performs no write and does not increment revision.",
    request: Schema.Struct({ ...model, viewId }),
    output: Schema.Struct({ ...revision, views: records }),
    async run({ modelId, viewId }, context) {
      const snapshot = await (await diagram()).refreshViewSources(modelId, viewId, context);
      return {
        ...revisionOf(snapshot),
        views: Object.values(snapshot.document.views)
          .filter((view) => view.id === viewId)
          .map((view) => ({
            viewId: view.id,
            sourceCount: view.sources?.length ?? 0,
            nodeCount: Object.keys(view.nodes).length,
            edgeCount: Object.keys(view.edges).length,
          })),
      };
    },
  });
}

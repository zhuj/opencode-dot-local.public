import { createHash } from "node:crypto";
import { Schema } from "effect";
import { z } from "zod";
import { operationSchema, parseChangeSet } from "./domain.js";
import { layoutFixes, planLayoutFix } from "./layout-fixes.js";
import {
  enhancedLayeredLayoutOptionsSchema,
  layeredLayoutOptionsSchema,
  layoutActionOptionsSchema,
  planSnapshotLayout,
  positionLayoutOptionsSchema,
  schematicOptionsSchema,
  typedLayoutOptionsSchema,
} from "./layout-planning.js";
import { compareViews } from "./layout-readability.js";
import { reviewLayout } from "./layout-review.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  diagnostics,
  expectedRevision,
  identifier,
  model,
  record,
  records,
  revision,
  revisionOf,
  snapshot,
  viewId,
} from "./mcp-schemas.ts";
import { parseInput } from "./profiles.js";
import { ALL_VIEW_ID } from "./projections.js";
import { buildSchemaOverview, schemaOverviewOptionsSchema } from "./schema-overview.js";
import {
  MAX_STRUCTREE_CARD_DIMENSION,
  measureStructreeCard,
} from "./structree-card-measurement.js";
import { typedViewLayouts } from "./typed-layout/catalog.js";

const MAX_OPERATIONS = 256;
const operationKinds = operationSchema.options.map((variant) => variant.shape.kind.value);
const operationRequest = Schema.Array(Schema.JsonObject)
  .check(Schema.isMinLength(1), Schema.isMaxLength(MAX_OPERATIONS))
  .annotate({
    description:
      "Ordered semantic operations. Get the exact kind-specific JSON Schema with diagram_get_operation_schema.",
  });
const change = Schema.Struct({ ...model, ...expectedRevision, operations: operationRequest });
const resultBudget = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1048576 })),
);
const preparedId = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200));
function viewReferences(modelId: string, ids: readonly string[]) {
  return ids.map((viewId) => ({
    modelId,
    viewId,
    uri: `dot-local://models/${encodeURIComponent(modelId)}/views/${encodeURIComponent(viewId)}`,
    resolve: { tool: "diagram_resolve_view", arguments: { modelId, viewId } },
  }));
}
const options = Schema.optionalKey(Schema.JsonObject).annotate({
  description:
    "Operation-specific settings; see diagram_get_operation_schema for exact fields, bounds and defaults.",
});

const schemaRequest = Schema.Struct({
  kinds: Schema.optionalKey(
    Schema.Array(Schema.Literals(operationKinds)).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(32),
    ),
  ),
  sections: Schema.optionalKey(
    Schema.Array(Schema.Literals(["operations", "layout", "schemaView"])).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(3),
    ),
  ),
  maxBytes: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 1048576 })),
  ),
});

function discoverSchemas({ kinds, sections, maxBytes: _maxBytes }: typeof schemaRequest.Type) {
  const metadata = { io: "input", target: "draft-2020-12" } as const;
  const selected = sections ?? (kinds ? ["operations"] : ["operations", "layout", "schemaView"]);
  const operations = z.toJSONSchema(operationSchema, metadata);
  if (kinds && operations.oneOf)
    operations.oneOf = operations.oneOf.filter((variant) => {
      const property = typeof variant === "object" ? variant.properties?.kind : undefined;
      const kind = typeof property === "object" && property !== null ? property.const : undefined;
      return kinds.some((candidate) => candidate === kind);
    });
  const schemas = {
    ...(selected.includes("operations") ? { operationSchema: operations } : {}),
    ...(selected.includes("layout")
      ? {
          layoutOptionsSchema: z.toJSONSchema(schematicOptionsSchema, metadata),
          layoutActionOptionsSchema: z.toJSONSchema(layoutActionOptionsSchema, metadata),
          layeredLayoutOptionsSchema: z.toJSONSchema(layeredLayoutOptionsSchema, metadata),
          enhancedLayeredLayoutOptionsSchema: z.toJSONSchema(
            enhancedLayeredLayoutOptionsSchema,
            metadata,
          ),
          positionLayoutOptionsSchema: z.toJSONSchema(positionLayoutOptionsSchema, metadata),
          typedLayoutOptionsSchema: z.toJSONSchema(typedLayoutOptionsSchema, metadata),
          typedLayouts: typedViewLayouts.map(
            ({
              id,
              version,
              systemId,
              label,
              description,
              viewTypes,
              defaultDirection,
              layerAxis,
            }) => ({
              id,
              version,
              systemId,
              label,
              description,
              viewTypes: [...viewTypes],
              defaultDirection,
              ...(layerAxis ? { layerAxis } : {}),
            }),
          ),
        }
      : {}),
    ...(selected.includes("schemaView")
      ? { schemaViewOptionsSchema: z.toJSONSchema(schemaOverviewOptionsSchema, metadata) }
      : {}),
  };
  return {
    ...schemas,
    schemaDigest: createHash("sha256").update(JSON.stringify(schemas)).digest("hex"),
    availableKinds: operationKinds,
    maxOperations: MAX_OPERATIONS,
  };
}

export function registerDiagramChanges({ register, diagram, readModel }: DiagramToolContext): void {
  register({
    name: "diagram_get_operation_schema",
    description:
      "Read exact operation schemas. Supply kinds to return only those variants; sections selects operations, layout or schemaView. Empty input retains the full legacy response. Filtered requests default to 16 KiB including compatibility text, or 64 KiB when layout discovery is selected; schemaDigest supports caching. Profile and batch rules are validated by diagram_preview_changes.",
    request: schemaRequest,
    output: Schema.Struct({
      operationSchema: Schema.optionalKey(record),
      layoutOptionsSchema: Schema.optionalKey(record),
      layoutActionOptionsSchema: Schema.optionalKey(record),
      layeredLayoutOptionsSchema: Schema.optionalKey(record),
      enhancedLayeredLayoutOptionsSchema: Schema.optionalKey(record),
      positionLayoutOptionsSchema: Schema.optionalKey(record),
      typedLayoutOptionsSchema: Schema.optionalKey(record),
      typedLayouts: Schema.optionalKey(records),
      schemaViewOptionsSchema: Schema.optionalKey(record),
      schemaDigest: Schema.String,
      availableKinds: Schema.Array(Schema.String),
      maxOperations: Schema.Int,
    }),
    budget: (args) =>
      args.kinds || args.sections || args.maxBytes !== undefined
        ? {
            maxBytes: args.maxBytes ?? (args.sections?.includes("layout") ? 65536 : 16384),
            arrays: [],
          }
        : undefined,
    run: discoverSchemas,
  });
  register({
    name: "diagram_preview_changes",
    description:
      "Validate an ordered batch against its original revision/checksum. Default returns the legacy proposed snapshot. Set prepare:true to retain the exact batch in a bounded expiring cache and return a compact semantic diff/changeSet.id; apply that ID with requestId without resending operations. Neither mode commits source, reserves a revision nor grants write authority. maxBytes bounds the complete MCP result including compatibility text; prepared results default to 32 KiB. If a direct snapshot does not fit, use prepare:true or a larger budget.",
    mode: "write",
    request: Schema.Struct({
      ...change.fields,
      prepare: Schema.optionalKey(Schema.Boolean),
      reviewViewId: Schema.optionalKey(viewId).annotate({
        description: "Compare an existing view before and after a non-prepared preview.",
      }),
      maxBytes: resultBudget,
    }),
    output: Schema.Struct({
      readability: Schema.optionalKey(record),
      preview: Schema.Struct({
        valid: Schema.Boolean,
        diagnostics,
        snapshot: Schema.optionalKey(snapshot),
        baseRevision: Schema.optionalKey(Schema.Int),
        changeSet: Schema.optionalKey(record),
        omittedDiagnostics: Schema.optionalKey(Schema.Int),
      }),
    }),
    budget: (args) =>
      args.prepare
        ? {
            maxBytes: args.maxBytes ?? 32768,
            arrays: [
              ["preview", "diagnostics"],
              ["preview", "changeSet", "summary", "changes"],
            ],
          }
        : args.maxBytes === undefined
          ? undefined
          : {
              maxBytes: args.maxBytes,
              arrays: [],
              overflow: {
                message:
                  "The complete preview exceeds maxBytes. Set prepare:true for a compact change summary or request a larger budget.",
                nextAction: "prepare:true",
              },
            },
    async run({ modelId, prepare, maxBytes, reviewViewId, ...request }) {
      const parsed = parseChangeSet(request);
      if (prepare)
        return {
          preview: await (await diagram()).prepareChanges(modelId, parsed, {
            maxBytes: Math.max(4096, Math.floor((maxBytes ?? 32768) / 2) - 1024),
          }),
        };
      const preview = await (await diagram()).preview(modelId, parsed);
      if (
        !reviewViewId ||
        !preview.snapshot ||
        parsed.operations.some(
          (op) =>
            (op.kind === "createView" || op.kind === "deleteView") && op.viewId === reviewViewId,
        )
      )
        return { preview };
      const { snapshot, profile } = await readModel(modelId, "preview");
      if (
        snapshot.checksum !== parsed.expectedChecksum ||
        (reviewViewId !== ALL_VIEW_ID &&
          (!Object.hasOwn(snapshot.document.views, reviewViewId) ||
            !Object.hasOwn(preview.snapshot.document.views, reviewViewId)))
      )
        return { preview };
      return {
        preview,
        readability: compareViews(
          snapshot.document,
          preview.snapshot.document,
          profile,
          reviewViewId,
        ),
      };
    },
  });
  register({
    name: "diagram_apply_changes",
    description:
      "Commit either a prepared {modelId,changeSetId,requestId} or legacy guarded operations. Prepared retries return the original durable source receipt, even after later edits or preview expiry; a requestId cannot identify another intent. Source commit and projection status are separate. Resolve uncertain outcomes with diagram_get_change_receipt; do not generate a new requestId blindly. Legacy operations still require exact original base guards.",
    mode: "destructive",
    request: Schema.Union([
      change,
      Schema.Struct({ ...model, changeSetId: preparedId, requestId: preparedId }),
    ]),
    budget: (args) =>
      "changeSetId" in args ? { maxBytes: 65536, arrays: [["viewReferences"]] } : undefined,
    output: Schema.Struct({
      snapshot: Schema.optionalKey(snapshot),
      receipt: Schema.optionalKey(record),
      replayed: Schema.optionalKey(Schema.Boolean),
      projection: Schema.optionalKey(record),
      viewReferences: Schema.optionalKey(records),
      omittedViewReferences: Schema.optionalKey(Schema.Int),
    }),
    async run({ modelId, ...request }) {
      if ("changeSetId" in request) {
        const result = await (await diagram()).applyPreparedChanges(modelId, request);
        return {
          ...result,
          ...(result.receipt.viewIds
            ? {
                viewReferences: viewReferences(modelId, result.receipt.viewIds),
                omittedViewReferences: result.receipt.omittedViewIds ?? 0,
              }
            : {}),
        };
      }
      const parsed = parseChangeSet(request);
      const committed = await (await diagram()).apply(modelId, parsed);
      const ids = [
        ...new Set(
          parsed.operations.flatMap((operation) =>
            "viewId" in operation &&
            (operation.viewId === "@all" ||
              Object.hasOwn(committed.document.views, operation.viewId))
              ? [operation.viewId]
              : [],
          ),
        ),
      ];
      return {
        snapshot: committed,
        viewReferences: viewReferences(modelId, ids.slice(0, 32)),
        omittedViewReferences: Math.max(0, ids.length - 32),
      };
    },
  });
  register({
    name: "diagram_get_prepared_change",
    description:
      "Read a retained prepared change and its immutable digests. Set includeOperations for a bounded page of exact operations. Expiry of preparation does not expire a committed request receipt; use diagram_get_change_receipt for outcomes.",
    request: Schema.Struct({
      ...model,
      changeSetId: preparedId,
      includeOperations: Schema.optionalKey(Schema.Boolean),
      offset: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 256 }))),
      limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 256 }))),
      maxBytes: resultBudget,
    }),
    output: Schema.Struct({
      changeSet: record,
      operations: Schema.optionalKey(records),
      page: Schema.optionalKey(record),
    }),
    budget: (args) => ({
      maxBytes: args.maxBytes ?? 32768,
      arrays: [["changeSet", "summary", "changes"]],
    }),
    async run({ modelId, changeSetId, maxBytes, ...options }) {
      return {
        ...(await (
          await diagram()
        ).getPreparedChange(modelId, changeSetId, {
          ...options,
          maxBytes: Math.max(4096, Math.floor((maxBytes ?? 32768) / 2) - 1024),
        })),
      };
    },
  });
  register({
    name: "diagram_get_change_receipt",
    description:
      "Read the immutable committed receipt for a prepared-change requestId. Null means no completed receipt is recorded; an interrupted journal can require explicit recovery. A missing response never proves rollback.",
    request: Schema.Struct({ ...model, requestId: preparedId }),
    output: Schema.Struct({ receipt: Schema.NullOr(record) }),
    async run({ modelId, requestId }) {
      return { receipt: await (await diagram()).getChangeReceipt(modelId, requestId) };
    },
  });
  register({
    name: "diagram_validate_model",
    description: "Return domain diagnostics for the committed model under its composed profile.",
    request: Schema.Struct(model),
    output: Schema.Struct({ diagnostics }),
    run: async ({ modelId }) => ({ diagnostics: await (await diagram()).validate(modelId) }),
  });
  register({
    name: "diagram_flush_layout",
    description:
      "Commit pending geometry writes for a model and return the committed snapshot. Use before reading tokens for a mandatory change if there are pending writes in this service.",
    mode: "write",
    request: Schema.Struct(model),
    output: Schema.Struct({ snapshot }),
    async run({ modelId }) {
      const service = await diagram();
      await service.flushGeometry(modelId);
      return { snapshot: await service.getModel(modelId) };
    },
  });
  register({
    name: "diagram_copy_model_with_unified_safe",
    description:
      "Copy a legacy SAFe model to a new isolated revision-zero model. Supply the source revision and checksum and an unused destination ID. Models with authoritative native records or project-only source profiles cannot be copied into an isolated model.",
    mode: "write",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      id: identifier.annotate({ description: "Unused destination model ID." }),
      name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
    }),
    output: Schema.Struct({ snapshot, report: record }),
    async run({ modelId, ...request }) {
      const { snapshot, report } = await (await diagram()).copyWithUnifiedSafe(modelId, request);
      return { snapshot, report };
    },
  });
  register({
    name: "diagram_review_layout",
    description:
      "Review a view without writing. Returns geometry metrics and advisory readability findings with node: and edge: occurrence targets. Check complete and omitted. Optionally estimate the verified Markdown body of one visible Structree card at a candidate width in the saved graph view; this is not full-card fit or model validation.",
    request: Schema.Struct({
      ...model,
      viewId,
      measureStructreeCard: Schema.optionalKey(
        Schema.Struct({
          occurrenceId: identifier.annotate({
            description: "Saved node occurrence ID, without node: prefix.",
          }),
          width: Schema.Finite.check(
            Schema.isGreaterThan(0),
            Schema.isLessThanOrEqualTo(MAX_STRUCTREE_CARD_DIMENSION),
          ).annotate({ description: "Candidate width in diagram units." }),
        }),
      ),
    }),
    output: Schema.Struct({
      ...revision,
      viewId,
      readOnly: Schema.Literal(true),
      report: record,
      measurement: Schema.optionalKey(record),
    }),
    async run({ modelId, viewId, measureStructreeCard: request }, { signal }) {
      const service = await diagram();
      const snapshot = await service.getModelForPreview(modelId);
      const profile = service.getModelProfile(snapshot.document);
      const report = reviewLayout(snapshot.document, profile, viewId);
      return {
        ...revisionOf(snapshot),
        viewId,
        readOnly: true as const,
        report,
        ...(request
          ? {
              measurement: await measureStructreeCard(
                service.repository,
                modelId,
                snapshot,
                profile,
                viewId,
                request,
                signal,
              ),
            }
          : {}),
      };
    },
  });
  register({
    name: "diagram_plan_layout_fixes",
    description:
      "Preview one ArchiMate presentation fix for selected node occurrences in a saved view. Inspect readability, then preview and apply the guarded changeSet. No writes.",
    request: Schema.Struct({
      ...model,
      viewId,
      action: Schema.Literals(layoutFixes),
      nodeIds: Schema.Array(identifier).check(Schema.isMinLength(1), Schema.isMaxLength(500)),
    }),
    output: Schema.Struct({
      ...revision,
      viewId,
      readOnly: Schema.Literal(true),
      readability: record,
      changeSet: Schema.Struct({ ...expectedRevision, operations: records }),
    }),
    async run({ modelId, ...input }) {
      const { snapshot, profile } = await readModel(modelId, "preview");
      const { operations, readability } = await planLayoutFix(snapshot.document, profile, input);
      return {
        ...revisionOf(snapshot),
        viewId: input.viewId,
        readOnly: true as const,
        readability,
        changeSet: {
          expectedRevision: snapshot.document.revision,
          expectedChecksum: snapshot.checksum,
          operations,
        },
      };
    },
  });
  register({
    name: "diagram_plan_layout",
    description:
      "Plan a layout without writing. Choose options.preset 'hierarchy', 'flow', or 'route' for the same actions as the editor; nodeIds scopes selected occurrences and rootIds chooses presentation roots without limiting scope. Route supports crossingPolicy:'balanced' with connectionRouting:'perpendicular' and edgeOverlap:'none' to trade clean point crossings against route length while preserving node geometry and view settings. Balanced preserves manual routes unless explicitly disabled; inspect unresolved-edge warnings before applying a partial proposal. Or use options.algorithm: 'schematic' (default, arrange+route), 'layered', 'layered-enhanced', 'radial', 'grid', 'circle', or 'typed' with options.layoutId. Discover exact options with diagram_get_operation_schema sections:['layout']. Returns a changeSet guarded by the original revision and checksum.",
    request: Schema.Struct({ ...model, viewId, options }),
    output: Schema.Struct({
      ...revision,
      viewId,
      readOnly: Schema.Literal(true),
      plan: record,
      readability: Schema.optionalKey(record),
      changeSet: Schema.Struct({ ...expectedRevision, operations: records }),
    }),
    async run({ modelId, ...input }) {
      const { snapshot, profile } = await readModel(modelId, "preview");
      return planSnapshotLayout(snapshot, profile, input);
    },
  });
  register({
    name: "diagram_get_schema_view",
    description:
      "Derive a read-only graph of model type definitions and allowed endpoint types. Defaults to the starting subsystem; options.systemIds:[] selects all. Type loops do not authorize instance self-edges.",
    request: Schema.Struct({ ...model, options }),
    output: Schema.Struct({ ...revision, schema: record }),
    async run({ modelId, options = {} }) {
      const parsed = parseInput(
        schemaOverviewOptionsSchema,
        options,
        "INVALID_SCHEMA_OPTIONS",
        "Schema overview options are invalid.",
      );
      const { snapshot, profile } = await readModel(modelId);
      return { ...revisionOf(snapshot), schema: buildSchemaOverview(profile, parsed) };
    },
  });
}

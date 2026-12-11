import { Schema } from "effect";
import { serializeEstimationExport } from "../subsystems/estimation/export.ts";
import {
  buildEstimationExport,
  buildEstimationTree,
  calculateEstimation,
  estimationKind,
} from "../subsystems/estimation/model.ts";
import { ESTIMATION_NODE_KINDS } from "../subsystems/estimation/vocabulary.ts";
import { DomainError, type ModelDocument, type Operation, type Profile } from "./contracts.js";
import {
  estimationAddNodeOperations,
  estimationCreateOperations,
  estimationLinkOperations,
  estimationReorderOperations,
  estimationReparentOperations,
  estimationSetEstimateOperations,
  estimationUpdateNodeOperations,
} from "./estimation-operations.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  diagnostics,
  expectedRevision,
  identifier,
  model,
  record,
  revision,
  revisionOf,
  snapshot,
  viewId,
} from "./mcp-schemas.ts";

const label = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256));
const scalar = Schema.Union([
  Schema.String.check(Schema.isMaxLength(4096)),
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
]);
const properties = Schema.Record(identifier, scalar);
const scopeFields = { ...model, rootId: Schema.optionalKey(identifier) };
const writeFields = { ...model, ...expectedRevision };
const pointValues = Schema.Struct({
  optimistic: Schema.Number,
  mostLikely: Schema.Number,
  pessimistic: Schema.Number,
});

export function registerEstimationTools({
  register,
  diagram,
  readModel,
}: DiagramToolContext): void {
  async function readScope(modelId: string, rootId?: string) {
    const current = await readModel(modelId);
    if (rootId !== undefined) {
      const entity = current.document.entities[rootId];
      if (
        !entity ||
        !estimationKind(
          current.profile.nodeTypes.find((type) => type.id === entity.type),
          current.profile.id,
        )
      ) {
        throw new DomainError(
          "ESTIMATION_NODE_NOT_FOUND",
          "The requested estimation root or subtree was not found.",
          [],
          404,
        );
      }
    }
    return current;
  }
  async function mutate(
    args: { modelId: string; expectedRevision: number; expectedChecksum: string },
    build: (document: ModelDocument, profile: Profile) => Operation[],
  ) {
    const current = await readModel(args.modelId);
    if (
      current.document.revision !== args.expectedRevision ||
      current.snapshot.checksum !== args.expectedChecksum
    )
      throw new DomainError("CONFLICT", "Read the current model before retrying.", [], 409);
    const operations = build(current.document, current.profile);
    const result = operations.length
      ? await (await diagram()).apply(args.modelId, {
          expectedRevision: args.expectedRevision,
          expectedChecksum: args.expectedChecksum,
          operations,
        })
      : current.snapshot;
    return { ...revisionOf(result), snapshot: result };
  }
  const mutationOutput = Schema.Struct({ ...revision, snapshot });
  register({
    name: "diagram_estimation_create",
    mode: "write",
    description:
      "Create an estimation root and specialized tree view atomically inside an existing model. Use diagram_create_model first if a new model/storage is needed. Every item remains a standard graph entity visible in General and All model. Requires current revision and checksum; retry after an uncertain result only after rereading the model.",
    request: Schema.Struct({
      ...writeFields,
      rootId: identifier,
      label,
      viewId: identifier,
      viewName: Schema.optionalKey(label),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) => estimationCreateOperations(document, profile, args)),
  });
  register({
    name: "diagram_estimation_get",
    description:
      "Read the semantic estimation forest or a selected subtree, stable parent/order/path identities, cross-links, external endpoint records, and three-point SP rollups. Totals follow the complete parent-of hierarchy regardless of collapsed branches or view filters. Null totals and explicit missing counts distinguish incomplete work from zero.",
    request: Schema.Struct(scopeFields),
    output: Schema.Struct({ ...revision, tree: record, calculation: record }),
    async run({ modelId, rootId }) {
      const current = await readScope(modelId, rootId);
      return {
        ...revisionOf(current.snapshot),
        tree: buildEstimationTree(current.document, current.profile, { rootId }),
        calculation: calculateEstimation(current.document, current.profile, { rootId }),
      };
    },
  });
  register({
    name: "diagram_estimation_add_node",
    mode: "write",
    description:
      "Add a typed estimation node and optional parent-of relationship in one guarded batch. Kinds: root, section, task, category, role, estimate, note. Supply relationshipId when parentId is given; beforeId/afterId inserts beside an existing child. Optional viewId includes the actual node and edge in that view. branchSide (auto/left/right) requires viewId and only changes that view. Estimate properties are optimistic/mostLikely/pessimistic in SP, all omitted for unknown.",
    request: Schema.Struct({
      ...writeFields,
      id: identifier,
      kind: Schema.Literals(ESTIMATION_NODE_KINDS),
      label,
      parentId: Schema.optionalKey(identifier),
      relationshipId: Schema.optionalKey(identifier),
      properties: Schema.optionalKey(properties),
      viewId: Schema.optionalKey(viewId),
      beforeId: Schema.optionalKey(identifier),
      afterId: Schema.optionalKey(identifier),
      branchSide: Schema.optionalKey(Schema.Literals(["auto", "left", "right"])),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) => estimationAddNodeOperations(document, profile, args)),
  });
  register({
    name: "diagram_estimation_update_node",
    mode: "write",
    description:
      "Edit an estimation node label and scalar properties using the same guarded graph validation as the editor. properties merge with existing fields; unsetProperties removes named fields. Use diagram_estimation_set_estimate to set or clear the complete SP triple together. branchSide is auto/left/right and requires viewId; it changes only that view's layout. Note kind is comment/idea/todo/warning/assumption.",
    request: Schema.Struct({
      ...writeFields,
      nodeId: identifier,
      label: Schema.optionalKey(label),
      properties: Schema.optionalKey(properties),
      unsetProperties: Schema.optionalKey(Schema.Array(identifier).check(Schema.isMaxLength(64))),
      viewId: Schema.optionalKey(viewId),
      branchSide: Schema.optionalKey(Schema.Literals(["auto", "left", "right"])),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        estimationUpdateNodeOperations(document, profile, {
          nodeId: args.nodeId,
          ...(args.viewId !== undefined ? { viewId: args.viewId } : {}),
          ...(args.branchSide !== undefined ? { branchSide: args.branchSide } : {}),
          ...(args.label !== undefined ? { label: args.label } : {}),
          ...(args.properties !== undefined ? { properties: args.properties } : {}),
          ...(args.unsetProperties !== undefined
            ? { unsetProperties: [...args.unsetProperties] }
            : {}),
        }),
      ),
  });
  register({
    name: "diagram_estimation_set_estimate",
    mode: "write",
    description:
      "Atomically set one estimate node's optimistic, mostLikely, and pessimistic story points (finite 0≤O≤M≤P), or pass points:null to clear all three as unestimated. Zero is a valid authored estimate. No conversion to hours, multiplier, or probabilistic confidence is implied.",
    request: Schema.Struct({
      ...writeFields,
      nodeId: identifier,
      points: Schema.NullOr(pointValues),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        estimationSetEstimateOperations(document, profile, args.nodeId, args.points),
      ),
  });
  register({
    name: "diagram_estimation_reparent",
    mode: "write",
    description:
      "Move a whole estimation subtree under another node, retaining entity identities and cross-links. Rejects cycles and invalid parent types. Appends after existing siblings. relationshipId is required only for an unparented node; existing parent-of relationship identity is retained. Optional viewId includes the new endpoints and link.",
    request: Schema.Struct({
      ...writeFields,
      nodeId: identifier,
      parentId: identifier,
      relationshipId: Schema.optionalKey(identifier),
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) => estimationReparentOperations(document, profile, args)),
  });
  register({
    name: "diagram_estimation_reorder",
    mode: "write",
    description:
      "Set sibling order by supplying every child ID of the specified parent exactly once. Only changed order properties are written. The revision/checksum guard prevents overwriting concurrent hierarchy edits; reordering changes neither estimate inputs nor totals.",
    request: Schema.Struct({
      ...writeFields,
      parentId: identifier,
      childIds: Schema.Array(identifier).check(Schema.isMaxLength(256)),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) => estimationReorderOperations(document, profile, args)),
  });
  register({
    name: "diagram_estimation_link",
    mode: "write",
    description:
      "Create a regular depends-on, requires, or relates cross-link between estimation nodes. Links never contribute to SP totals and do not change parentage. For cross-system links use the model's generic relationship tools with an allowed composed relationship type; exports retain those external links too.",
    request: Schema.Struct({
      ...writeFields,
      id: identifier,
      kind: Schema.Literals(["depends-on", "requires", "relates"]),
      sourceId: identifier,
      targetId: identifier,
      label: Schema.optionalKey(label),
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) => estimationLinkOperations(document, profile, args)),
  });
  register({
    name: "diagram_estimation_calculate",
    description:
      "Calculate unadjusted three-point story-point inputs and the PERT weighted estimate (O+4M+P)/6 over unique parent-of descendant estimate nodes. Returns complete totals separately from known subtotals, missing estimate/task/role coverage, diagnostics, and per-node rollups. Does not alter the graph.",
    request: Schema.Struct(scopeFields),
    output: Schema.Struct({ ...revision, calculation: record }),
    async run({ modelId, rootId }) {
      const current = await readScope(modelId, rootId);
      return {
        ...revisionOf(current.snapshot),
        calculation: calculateEstimation(current.document, current.profile, { rootId }),
      };
    },
  });
  register({
    name: "diagram_estimation_validate",
    description:
      "Validate the estimation subtree, three-point inputs, single-parent hierarchy, and coverage. Missing estimates are explicit incomplete work; malformed triples/hierarchy are errors. Read-only; shared graph mutations also enforce the estimation notation and its property rules.",
    request: Schema.Struct(scopeFields),
    output: Schema.Struct({
      ...revision,
      valid: Schema.Boolean,
      complete: Schema.Boolean,
      summary: record,
      diagnostics,
    }),
    async run({ modelId, rootId }) {
      const current = await readScope(modelId, rootId);
      const result = calculateEstimation(current.document, current.profile, { rootId });
      return {
        ...revisionOf(current.snapshot),
        valid: result.valid,
        complete: result.summary.complete,
        summary: result.summary,
        diagnostics: result.diagnostics,
      };
    },
  });
  register({
    name: "diagram_estimation_export",
    description:
      "Return a complete versioned JSON or YAML estimation document for external XLSX conversion: canonical nodes/edges, boundary endpoint identities, hierarchy, numeric contribution rows, and separate rollups/policies. JSON and YAML represent the same data; no files are written. maxBytes defaults to 262144 (maximum 8388608); oversize exports fail without truncation—select a smaller root or use the editor download.",
    request: Schema.Struct({
      ...scopeFields,
      format: Schema.Literals(["json", "yaml"]),
      maxBytes: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 8388608 })),
      ),
    }),
    output: Schema.Struct({
      ...revision,
      format: Schema.Literals(["json", "yaml"]),
      mimeType: Schema.String,
      filename: Schema.String,
      bytes: Schema.Int,
      content: Schema.String,
    }),
    async run({ modelId, rootId, format, maxBytes }) {
      const current = await readScope(modelId, rootId);
      const content = serializeEstimationExport(
        buildEstimationExport(current.snapshot, current.profile, { rootId }),
        format,
      );
      const bytes = Buffer.byteLength(content);
      if (bytes > (maxBytes ?? 262144))
        throw new DomainError(
          "ESTIMATION_EXPORT_TOO_LARGE",
          "The complete export exceeds maxBytes. Select a smaller root, increase maxBytes, or use the editor download.",
          [],
          413,
        );
      return {
        ...revisionOf(current.snapshot),
        format,
        mimeType: format === "json" ? "application/json" : "application/yaml",
        filename: `${modelId}${rootId ? `-${rootId}` : ""}-estimation.${format}`,
        bytes,
        content,
      };
    },
  });
}

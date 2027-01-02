import { Schema } from "effect";
import { DomainError } from "./contracts.js";
import {
  evolutionApplyRequestSchema,
  evolutionCaptureRequestSchema,
  evolutionChangeRequestSchema,
  evolutionCompareRequestSchema,
  evolutionMergeApplySchema,
  evolutionMergeRequestSchema,
  evolutionOperationRequestSchema,
} from "./evolution-requests.js";
import { modelEvolutionService } from "./evolution-runtime.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  expectedRevision,
  identifier,
  model,
  viewId as projectedViewId,
  record,
} from "./mcp-schemas.ts";
import { parseInput } from "./profiles.js";
import type { ViewReconciliationRequest } from "./view-evolution/contracts.js";
import {
  createViewReconciliationRequestSchema,
  viewReconciliationApplySchema,
} from "./view-evolution/schemas.js";
import { viewSourcesSchema } from "./view-filters.js";

const artifactId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/));
const viewIds = Schema.Array(identifier).check(Schema.isMinLength(1), Schema.isMaxLength(64));
const result = Schema.Struct({ result: record });
const maxBytes = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1048576 })),
);
const previewSchema = createViewReconciliationRequestSchema(viewSourcesSchema);

export function registerDiagramEvolution({ register, diagram }: DiagramToolContext): void {
  register({
    name: "diagram_get_view_update_status",
    description:
      "Read saved-view freshness, update policy, pause state and manual/generated/excluded counts. An unchecked view is a candidate, not a confirmed delta. This does not evaluate queries or modify membership.",
    request: Schema.Struct({ ...model, viewIds: Schema.optionalKey(viewIds) }),
    output: Schema.Struct({ views: Schema.Array(record) }),
    async run({ modelId, viewIds }) {
      return { views: await (await diagram()).viewEvolutionStatus(modelId, viewIds) };
    },
  });
  register({
    name: "diagram_preview_view_updates",
    description:
      "Read-only complete reconciliation review for selected ordinary views. Returns additions/removals, source and manual support reasons, intent changes, placement metrics, issues and exact guarded candidate operations. Failed or over-limit queries keep saved contents. mode=add-only preserves existing membership; full layout requires placement=rebuild. Keep/exclude decisions are persistent view intent, never semantic deletion. Apply only the returned planId.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      viewIds,
      mode: Schema.optionalKey(Schema.Literals(["sync", "add-only"])),
      placement: Schema.optionalKey(
        Schema.Literals(["place-new", "preserve", "arrange-affected", "rebuild"]),
      ),
      decisions: Schema.optionalKey(Schema.JsonObject),
      sources: Schema.optionalKey(Schema.JsonObject),
      maxBytes,
    }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ modelId, maxBytes: _maxBytes, ...input }) {
      const parsed = parseInput(
        previewSchema,
        input,
        "VIEW_UPDATE_INVALID",
        "The view update request is invalid",
      ) as ViewReconciliationRequest;
      return { result: { ...(await (await diagram()).planViewReconciliation(modelId, parsed)) } };
    },
  });
  register({
    name: "diagram_apply_view_updates",
    mode: "write",
    description:
      "Commit an exact reviewed view update plan. Rejects stale model/profile/view inputs; never silently rebases or reruns a changed query. requestId makes retry idempotent. Optional viewIds selects ready views in the reviewed batch. Returns actual before/after receipt and inverse operations; model objects are not created or deleted.",
    request: Schema.Struct({
      ...model,
      planId: Schema.String,
      requestId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
      viewIds: Schema.optionalKey(viewIds),
    }),
    output: result,
    async run({ modelId, ...input }) {
      return {
        result: {
          ...(await (
            await diagram()
          ).applyViewReconciliation(
            modelId,
            parseInput(
              viewReconciliationApplySchema,
              input,
              "VIEW_UPDATE_INVALID",
              "Invalid apply request",
            ),
          )),
        },
      };
    },
  });
  register({
    name: "diagram_get_view_update_history",
    description:
      "Read durable reviewed and automatic view update activity. Supply receiptId to read one exact before/after receipt and inverse; otherwise list recent entries. A receipt may be reverted only while its affected views still match the committed result.",
    request: Schema.Struct({
      ...model,
      receiptId: Schema.optionalKey(
        Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
      ),
      limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
      maxBytes,
    }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ modelId, receiptId, limit }) {
      const service = await diagram();
      return {
        result: receiptId
          ? { receipt: await service.getViewUpdateReceipt(modelId, receiptId) }
          : { entries: await service.listViewUpdateReceipts(modelId, limit ?? 20) },
      };
    },
  });
  register({
    name: "diagram_revert_view_update",
    mode: "write",
    description:
      "Revert an exact recorded view update, including automatic membership changes, using its original requestId as receiptId. Rejects affected views edited since that receipt and preserves unrelated live model edits. The new requestId makes retry idempotent and records the reversal.",
    request: Schema.Struct({
      ...model,
      receiptId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
      requestId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
    }),
    output: result,
    async run({ modelId, ...input }) {
      return { result: { ...(await (await diagram()).revertViewReconciliation(modelId, input)) } };
    },
  });

  const target = { ...model, scenarioId: Schema.optionalKey(artifactId) };
  async function evolutionTarget(modelId: string, scenarioId?: string) {
    const evolution = await modelEvolutionService(await diagram());
    if (scenarioId && (await evolution.getScenario(scenarioId)).modelId !== modelId)
      throw new DomainError(
        "EVOLUTION_TARGET_MISMATCH",
        "The scenario belongs to another model.",
        [],
        409,
      );
    return evolution;
  }
  register({
    name: "diagram_get_model_change_recipes",
    description:
      "Discover versioned SAFe, ArchiMate and common model-change recipes with autogenerated parameter/mapping descriptors and existing object choices. Optional scenarioId reads the isolated scenario catalog. Type compatibility never supplies missing domain facts.",
    request: Schema.Struct({ ...target, maxBytes }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ modelId, scenarioId }) {
      const evolution = await evolutionTarget(modelId, scenarioId);
      return {
        result: {
          ...(await (scenarioId
            ? evolution.catalogForScenario(scenarioId)
            : evolution.catalog(modelId))),
        },
      };
    },
  });
  register({
    name: "diagram_preview_model_change",
    description:
      "Preview a deterministic model-change recipe or explicit operations in the live model or isolated scenario. Provide exactly recipeId+values, or operations. Returns model/membership/geometry/settings differences, required mappings, native source patches, warnings and an expiring previewId. No model writes. Use returned original revision/checksum when applying.",
    request: Schema.Struct({
      ...target,
      ...expectedRevision,
      recipeId: Schema.optionalKey(identifier),
      version: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
      values: Schema.optionalKey(Schema.JsonObject),
      operations: Schema.optionalKey(
        Schema.Array(Schema.JsonObject).check(Schema.isMinLength(1), Schema.isMaxLength(256)),
      ),
      maxBytes,
    }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ modelId, scenarioId, maxBytes: _maxBytes, ...input }) {
      const evolution = await evolutionTarget(modelId, scenarioId);
      if (input.operations !== undefined) {
        if (
          input.recipeId !== undefined ||
          input.values !== undefined ||
          input.version !== undefined
        )
          throw new DomainError(
            "MODEL_CHANGE_INVALID",
            "Choose a recipe or explicit operations.",
            [],
            400,
          );
        const parsed = parseInput(
          evolutionOperationRequestSchema,
          input,
          "MODEL_CHANGE_INVALID",
          "Invalid operations request",
        );
        return {
          result: {
            ...(await (scenarioId
              ? evolution.previewScenarioOperations(scenarioId, parsed)
              : evolution.previewOperations(modelId, parsed))),
          },
        };
      }
      const parsed = parseInput(
        evolutionChangeRequestSchema,
        input,
        "MODEL_CHANGE_INVALID",
        "Invalid recipe request",
      );
      return {
        result: {
          ...(await (scenarioId
            ? evolution.previewScenarioChange(scenarioId, parsed)
            : evolution.previewChange(modelId, parsed))),
        },
      };
    },
  });
  register({
    name: "diagram_apply_model_change",
    mode: "write",
    description:
      "Apply an exact reviewed model change to its original live model or isolated scenario. Native SAFe records use their authoritative guarded source adapter. A committed source with a blocked diagram projection is reported as committed and must not be retried as a new edit. View refresh is separate and follows its saved policy.",
    request: Schema.Struct({ ...target, ...expectedRevision, previewId: artifactId }),
    output: result,
    async run({ modelId, scenarioId, ...input }) {
      const evolution = await evolutionTarget(modelId, scenarioId);
      const parsed = parseInput(
        evolutionApplyRequestSchema,
        input,
        "MODEL_CHANGE_INVALID",
        "Invalid apply request",
      );
      return {
        result: {
          ...(await (scenarioId
            ? evolution.applyScenarioChange(scenarioId, parsed)
            : evolution.applyChange(modelId, parsed))),
        },
      };
    },
  });
  register({
    name: "diagram_capture_snapshot",
    mode: "write",
    description:
      "Persist an immutable bounded historical snapshot of the whole observed model or one saved view. Captures resolved objects/relations, composed profile, provenance, query configuration and exact geometry. Coverage discloses omitted or unavailable context; linked external assets are not copied. A snapshot never resolves missing historical data from live sources.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
      scope: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("model") }),
        Schema.Struct({ kind: Schema.Literal("view"), viewId: projectedViewId }),
      ]),
      note: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4000))),
    }),
    output: result,
    async run({ modelId, ...input }) {
      const snapshot = await (await modelEvolutionService(await diagram())).captureSnapshot(
        modelId,
        parseInput(
          evolutionCaptureRequestSchema,
          input,
          "EVOLUTION_INVALID",
          "Invalid capture request",
        ),
      );
      return {
        result: {
          id: snapshot.id,
          name: snapshot.name,
          modelId: snapshot.modelId,
          checksum: snapshot.checksum,
          coverage: snapshot.coverage,
        },
      };
    },
  });
  register({
    name: "diagram_list_model_states",
    description:
      "List immutable snapshots and isolated target scenarios for a model, including scope and completeness.",
    request: Schema.Struct(model),
    output: Schema.Struct({ snapshots: Schema.Array(record), scenarios: Schema.Array(record) }),
    async run({ modelId }) {
      const evolution = await modelEvolutionService(await diagram());
      const [snapshots, scenarios] = await Promise.all([
        evolution.listSnapshots(modelId),
        evolution.listScenarios(modelId),
      ]);
      return { snapshots, scenarios };
    },
  });
  register({
    name: "diagram_get_model_state",
    description:
      "Read a captured snapshot or isolated scenario without querying live objects. Default omits the large document/profile/native-record payload; includeDocument=true returns the whole captured state within the requested byte budget, never a silently truncated historical model.",
    request: Schema.Struct({
      kind: Schema.Literals(["snapshot", "scenario"]),
      stateId: artifactId,
      includeDocument: Schema.optionalKey(Schema.Boolean),
      maxBytes,
    }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ kind, stateId, includeDocument }) {
      const evolution = await modelEvolutionService(await diagram());
      const state = await (kind === "snapshot"
        ? evolution.getSnapshot(stateId)
        : evolution.getScenario(stateId));
      if (includeDocument) return { result: { ...state } };
      const {
        document: _document,
        profile: _profile,
        nativeSources: _nativeSources,
        nativeSchemas: _nativeSchemas,
        ...summary
      } = state;
      return { result: summary };
    },
  });
  register({
    name: "diagram_create_target_scenario",
    mode: "write",
    description:
      "Create an isolated editable target scenario from an immutable snapshot. Canonical IDs are retained, but scenario model/native records are stored separately from live authoritative sources. Creating another ordinary view or model name is not scenario isolation.",
    request: Schema.Struct({
      snapshotId: artifactId,
      name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
    }),
    output: result,
    async run({ snapshotId, name }) {
      const scenario = await (await modelEvolutionService(await diagram())).createScenario(
        snapshotId,
        { name },
      );
      return {
        result: {
          id: scenario.id,
          name: scenario.name,
          modelId: scenario.modelId,
          revision: scenario.revision,
          checksum: scenario.checksum,
          sourceSnapshotId: scenario.sourceSnapshotId,
          coverage: scenario.coverage,
        },
      };
    },
  });
  register({
    name: "diagram_compare_model_states",
    description:
      "Read-only layered comparison between live, snapshot or scenario states. Changes are classified separately as semantics, view membership, geometry and settings. A two-state diff is informational; use three-way scenario merge preview to identify conflicts with independent live changes.",
    request: Schema.Struct({ before: Schema.JsonObject, after: Schema.JsonObject, maxBytes }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ before, after }) {
      const input = parseInput(
        evolutionCompareRequestSchema,
        { before, after },
        "EVOLUTION_INVALID",
        "Invalid state comparison",
      );
      return {
        result: {
          ...(await (
            await modelEvolutionService(await diagram())
          ).compareStates(input.before, input.after)),
        },
      };
    },
  });
  register({
    name: "diagram_preview_scenario_merge",
    description:
      "Compare immutable baseline, current live model and isolated target scenario. Preserve independent changes; expose field/endpoint, delete/modify and add/add conflicts. resolutions maps conflict IDs to current/scenario/baseline or custom values. Preview stays non-applicable until every conflict and validation issue is resolved; no implicit rebase at apply.",
    request: Schema.Struct({
      scenarioId: artifactId,
      ...expectedRevision,
      expectedScenarioRevision: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      expectedScenarioChecksum: expectedRevision.expectedChecksum,
      resolutions: Schema.optionalKey(Schema.JsonObject),
      maxBytes,
    }),
    output: result,
    budget: (args) => ({ maxBytes: args.maxBytes ?? 131072, arrays: [] }),
    async run({ scenarioId, maxBytes: _maxBytes, ...input }) {
      const parsed = parseInput(
        evolutionMergeRequestSchema,
        input,
        "EVOLUTION_INVALID",
        "Invalid merge preview",
      );
      return {
        result: {
          ...(await (
            await modelEvolutionService(await diagram())
          ).previewScenarioMerge(scenarioId, parsed)),
        },
      };
    },
  });
  register({
    name: "diagram_apply_scenario_merge",
    mode: "write",
    description:
      "Apply the exact reviewed target-to-live candidate, guarded by both live revision/checksum and scenario revision/checksum. Keeps snapshots and scenarios available after application. Does not automatically reconstruct layouts.",
    request: Schema.Struct({
      scenarioId: artifactId,
      previewId: artifactId,
      ...expectedRevision,
      expectedScenarioRevision: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
      expectedScenarioChecksum: expectedRevision.expectedChecksum,
    }),
    output: result,
    async run({ scenarioId, ...input }) {
      const parsed = parseInput(
        evolutionMergeApplySchema,
        input,
        "EVOLUTION_INVALID",
        "Invalid merge apply",
      );
      return {
        result: {
          ...(await (
            await modelEvolutionService(await diagram())
          ).applyScenarioMerge(scenarioId, parsed)),
        },
      };
    },
  });
}

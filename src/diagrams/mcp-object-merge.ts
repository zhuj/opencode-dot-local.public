import { Schema } from "effect";
import { z } from "zod";
import type { DiagramToolContext } from "./mcp-context.ts";
import { expectedRevision, model, record } from "./mcp-schemas.ts";
import { objectConversionRequestSchema } from "./object-conversion/index.js";
import { objectMergeApplyRequestSchema } from "./object-merge/requests.js";
import { objectMergeService } from "./object-merge/runtime.js";
import {
  equivalenceChangeRequestSchema,
  objectMergeRequestSchema,
} from "./object-merge/schemas.js";
import type {
  ObjectConversionPlan,
  ObjectMergeApplyResult,
  ObjectMergePlan,
  ObjectMergeReceipt,
} from "./object-merge/service.js";
import { parseInput } from "./profiles.js";

const member = Schema.String.check(Schema.isPattern(/^[A-Za-z][A-Za-z0-9_.:-]{0,192}$/));
const members = Schema.Array(member).check(Schema.isMinLength(1), Schema.isMaxLength(10_000));
const planId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/));
const requestId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/));
const offset = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 64 * 1024 * 1024 })),
);
const limit = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 })),
);
const maxBytes = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 4096, maximum: 1048576 })),
);
const output = Schema.Struct({ result: record });
const budget = (args: { maxBytes?: number }) => ({ maxBytes: args.maxBytes ?? 262144, arrays: [] });

/** Whole review rows only; omitted sections remain addressable by plan ID and hash. */
function previewSummary(plan: ObjectMergePlan, maximum = 262144): Record<string, unknown> {
  const conversion = plan.kind === "conversion" ? (plan as ObjectConversionPlan) : undefined;
  const result: Record<string, unknown> = {
    planId: plan.planId,
    modelId: plan.modelId,
    kind: plan.kind,
    baseRevision: plan.baseRevision,
    baseChecksum: plan.baseChecksum,
    profileDigest: plan.profileDigest,
    planDigest: plan.planDigest,
    proposedChecksum: plan.proposedChecksum,
    createdAt: plan.createdAt,
    expiresAt: plan.expiresAt,
    valid: plan.valid,
    changed: plan.changed,
    canApply: plan.canApply,
    native: plan.native,
    counts: {
      groups: plan.groups.length,
      conflicts: plan.conflicts.length,
      unresolved: plan.unresolvedConflictIds.length,
      changes: plan.changes.length,
      nativeChanges: plan.nativeChanges?.length ?? 0,
      retainedViewChanges: plan.retainedViewChanges?.length ?? 0,
      peerChanges: plan.peerChanges?.length ?? 0,
      ...(conversion
        ? {
            nodes: conversion.nodeChanges.length,
            relationships: conversion.relationshipChanges.length,
            views: conversion.affectedViews.length,
            mergeGroups: conversion.mergeGroups.length,
          }
        : {}),
    },
    groups: [],
    conflicts: [],
    changes: [],
    warnings: [],
    diagnostics: [],
    omitted: { before: true, proposed: true },
    completePlan: {
      tool: "diagram_get_object_merge_plan",
      planId: plan.planId,
      sections: [
        "conflicts",
        "changes",
        "nativeChanges",
        "retainedViewChanges",
        "peerChanges",
        "aliases",
        ...(conversion
          ? [
              "nodeChanges",
              "relationshipChanges",
              "affectedViews",
              "resultingEntityIds",
              "mergeGroups",
            ]
          : []),
        "json",
      ],
    },
  };
  const omitted = result.omitted as Record<string, unknown>;
  const cap = Math.max(1024, maximum / 3);
  const sections: [string, readonly unknown[]][] = [
    ["groups", plan.groups],
    ["conflicts", plan.conflicts],
    ["changes", plan.changes],
    ["warnings", plan.warnings],
    ["diagnostics", plan.diagnostics],
  ];
  if (conversion) {
    result.mode = conversion.mode;
    sections.push(
      ["nodeChanges", conversion.nodeChanges],
      ["relationshipChanges", conversion.relationshipChanges],
      ["affectedViews", conversion.affectedViews],
      ["resultingEntityIds", conversion.resultingEntityIds],
      ["mergeGroups", conversion.mergeGroups],
    );
  }
  for (const [name, rows] of sections) {
    result[name] ??= [];
    const selected = result[name] as unknown[];
    for (const row of rows) {
      selected.push(row);
      if (Buffer.byteLength(JSON.stringify(result)) > cap) {
        selected.pop();
        break;
      }
    }
    if (selected.length !== rows.length) omitted[name] = rows.length - selected.length;
  }
  if (plan.nativeChanges?.length) omitted.nativeChanges = plan.nativeChanges.length;
  if (plan.retainedViewChanges?.length)
    omitted.retainedViewChanges = plan.retainedViewChanges.length;
  if (plan.peerChanges?.length) omitted.peerChanges = plan.peerChanges.length;
  return JSON.parse(JSON.stringify(result)) as Record<string, unknown>;
}
function receiptSummary(receipt: ObjectMergeReceipt): Record<string, unknown> {
  return {
    version: receipt.version,
    modelId: receipt.modelId,
    kind: receipt.kind,
    planId: receipt.planId,
    planDigest: receipt.planDigest,
    requestId: receipt.requestId,
    payloadHash: receipt.payloadHash,
    baseRevision: receipt.baseRevision,
    baseChecksum: receipt.baseChecksum,
    revision: receipt.revision,
    checksum: receipt.checksum,
    recordedAt: receipt.recordedAt,
    native: receipt.native,
    ...(receipt.projection ? { projection: receipt.projection } : {}),
    completeReceipt: {
      tool: "diagram_get_object_merge_receipt",
      requestId: receipt.requestId,
      section: "json",
    },
  };
}
const appliedSummary = (result: ObjectMergeApplyResult) => ({
  replayed: result.replayed,
  native: result.native,
  ...(result.projection ? { projection: result.projection } : {}),
  receipt: receiptSummary(result.receipt),
  before: { revision: result.before.document.revision, checksum: result.before.checksum },
  snapshot: { revision: result.snapshot.document.revision, checksum: result.snapshot.checksum },
});

export function registerDiagramObjectMerge({ register, diagram }: DiagramToolContext): void {
  register({
    name: "diagram_get_object_merge_schema",
    description:
      "Discover equivalence, node conversion and reviewed same-type merge request schemas. is-the-same classes are undirected connected components and can contain different canonical types; only same-type groups are merge-eligible. Preview saves a durable review artifact without changing model/source objects; apply accepts only the returned planId and a stable requestId.",
    request: Schema.Struct({ maxBytes }),
    output,
    budget,
    run() {
      return {
        result: {
          equivalence: z.toJSONSchema(equivalenceChangeRequestSchema),
          merge: z.toJSONSchema(objectMergeRequestSchema),
          conversion: z.toJSONSchema(objectConversionRequestSchema),
          apply: z.toJSONSchema(objectMergeApplyRequestSchema),
          semantics: {
            join: "Union complete components containing the selected members; an equivalence assertion does not merge objects.",
            detach:
              "Remove all equivalence links crossing from the selected block to the remainder, including transitive paths.",
            split:
              "Supply a complete partition of one current class; every class member occurs exactly once.",
            merge:
              "Choose survivors and resolve field, relation, query, reference, and source conflicts; every affected view is repaired explicitly.",
            conversion:
              "Generate an equivalent concept from a node, or specialize concepts in place or as linked copies. Map incompatible links explicitly and validate every saved view. After applying, use the resulting same-type groups in a separate merge preview.",
          },
          workflow: [
            "List or show an equivalence class",
            "Preview membership change or object merge",
            "Inspect every conflict and the complete affected-view/native effects",
            "Apply the exact plan with one requestId; retry uncertain outcomes using that same ID",
          ],
        },
      };
    },
  });
  register({
    name: "diagram_get_object_conversion_schema",
    description:
      "Discover guarded node-generation and conversion requests, link mappings and the exact reviewed apply contract. Conversion validates the complete model and every saved view before application.",
    request: Schema.Struct({ maxBytes }),
    output,
    budget,
    run() {
      return {
        result: {
          conversion: z.toJSONSchema(objectConversionRequestSchema),
          apply: z.toJSONSchema(objectMergeApplyRequestSchema),
          semantics: {
            "equivalent-concept":
              "Preserve the source node and create a canonical concept linked by is-the-same.",
            "in-place":
              "Retain concept IDs and saved occurrences while changing their authored node type and reviewed incident links.",
            related:
              "Preserve concepts and their links; create equivalent specialized nodes and optionally copy their incident links.",
            mappings:
              "Supply explicit mappings for incompatible relationships; no link is silently removed or assigned a guessed meaning.",
            merge:
              "Apply conversion, then preview a same-type merge of resulting objects with the existing merge tools.",
            sourceOwnership:
              "Native source projections can generate equivalent concepts. Their source-owned types are changed through their source editors.",
          },
          review:
            "Inspect the returned plan and all diagnostics. Apply only by planId/requestId; reuse the same requestId after an uncertain response.",
        },
      };
    },
  });
  register({
    name: "diagram_list_equivalence_classes",
    description:
      "List observed is-the-same connected components with member identities and canonical same-type merge groups. Native and modeled types are distinct even when labels match. includeSingletons defaults false. Each page carries the model revision/checksum; restart pagination if they change. Read-only; no object or edge writes.",
    request: Schema.Struct({
      ...model,
      includeSingletons: Schema.optionalKey(Schema.Boolean),
      offset,
      limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, maxBytes: _maxBytes, ...input }) {
      return {
        result: {
          ...(await (await objectMergeService(await diagram())).listClasses(modelId, input)),
        },
      };
    },
  });
  register({
    name: "diagram_get_equivalence_class",
    description:
      "Show the component containing an existing member or a durable merged alias. Returns a complete class summary and a page of members, recorded equivalence links, or same-type groups. A singleton is returned for an unlinked active object. This does not infer equivalence from labels.",
    request: Schema.Struct({
      ...model,
      memberId: member,
      section: Schema.optionalKey(Schema.Literals(["members", "relationships", "mergeGroups"])),
      offset,
      limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, memberId, section = "members", offset: start = 0, limit: size = 50 }) {
      const detail = await (await objectMergeService(await diagram())).getClass(modelId, memberId),
        value = detail.class;
      const rows =
        section === "members"
          ? value.members
          : section === "relationships"
            ? value.relationshipIds
            : value.mergeGroups;
      const page = rows.slice(start, start + size);
      return {
        result: {
          modelId,
          revision: detail.revision,
          checksum: detail.checksum,
          profileDigest: detail.profileDigest,
          requestedMemberId: memberId,
          classId: value.id,
          memberCount: value.memberIds.length,
          relationshipCount: value.relationshipIds.length,
          mergeGroupCount: value.mergeGroups.length,
          section,
          rows: page,
          total: rows.length,
          offset: start,
          nextOffset: start + page.length < rows.length ? start + page.length : null,
        },
      };
    },
  });
  register({
    name: "diagram_preview_equivalence_change",
    mode: "write",
    description:
      "Save an exact review artifact for an equivalence membership change without changing model/source objects. action=join unions components; detach removes all crossing links for the selected block, not just one redundant edge; split requires a complete partition. Heterogeneous members are allowed. Source/query conflicts require explicit resolutions in a new preview. Returns a bounded review and planDigest; inspect omitted details with diagram_get_object_merge_plan before applying.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      action: Schema.Literals(["join", "detach", "split"]),
      memberIds: Schema.optionalKey(members),
      classMemberId: Schema.optionalKey(member),
      partitions: Schema.optionalKey(
        Schema.Array(members).check(Schema.isMinLength(2), Schema.isMaxLength(10_000)),
      ),
      resolutions: Schema.optionalKey(Schema.JsonObject),
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, maxBytes: bytes, ...input }) {
      const parsed = parseInput(
        equivalenceChangeRequestSchema,
        input,
        "OBJECT_MERGE_INVALID",
        "Invalid equivalence request.",
      );
      return {
        result: previewSummary(
          await (await objectMergeService(await diagram())).previewEquivalence(modelId, parsed),
          bytes,
        ),
      };
    },
  });
  register({
    name: "diagram_preview_object_merge",
    mode: "write",
    description:
      "Prepare a verifiable exact object-merge plan without changing model/source objects. Supply groups with explicit survivor/member identities; each group must share its canonical type. Preliminary conflicts expose property choices, duplicate/self relations, all affected view occurrences, saved query references and canonical native-source effects. Supply explicit resolutions and preview again. Returns planId, guards, planDigest, diagnostics and bounded review sections; inspect omitted details with diagram_get_object_merge_plan. Never applies inline.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      groups: Schema.Array(
        Schema.Struct({
          survivorId: member,
          memberIds: members,
          requireEquivalence: Schema.optionalKey(Schema.Boolean),
        }),
      ).check(Schema.isMinLength(1), Schema.isMaxLength(256)),
      resolutions: Schema.optionalKey(Schema.JsonObject),
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, maxBytes: bytes, ...input }) {
      const parsed = parseInput(
        objectMergeRequestSchema,
        input,
        "OBJECT_MERGE_INVALID",
        "Invalid merge request.",
      );
      return {
        result: previewSummary(
          await (await objectMergeService(await diagram())).previewMerge(modelId, parsed),
          bytes,
        ),
      };
    },
  });
  register({
    name: "diagram_preview_object_conversion",
    mode: "write",
    description:
      "Prepare exact node generation or conversion without changing model objects. Use equivalent-concept for any existing node, in-place or related for concept specialization. Supply per-node values and explicit incident relationship mappings where needed. Validates all model nodes, links and saved views, including views not currently open. Inspect the complete stored plan using diagram_get_object_merge_plan; blocked previews cannot apply.",
    request: Schema.Struct({
      ...model,
      ...expectedRevision,
      mode: Schema.Literals(["equivalent-concept", "in-place", "related"]),
      entityIds: members,
      targetTypeId: Schema.optionalKey(member),
      nodeOverrides: Schema.optionalKey(Schema.JsonObject),
      relationshipMappings: Schema.optionalKey(Schema.JsonObject),
      includeRelationships: Schema.optionalKey(Schema.Boolean),
      viewId: Schema.optionalKey(Schema.String),
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, maxBytes: bytes, ...input }) {
      const request = parseInput(
        objectConversionRequestSchema,
        input,
        "OBJECT_CONVERSION_INVALID",
        "Invalid node conversion request.",
      );
      return {
        result: previewSummary(
          await (await objectMergeService(await diagram())).previewConversion(modelId, request),
          bytes,
        ),
      };
    },
  });
  for (const kind of ["equivalence", "merge", "conversion"] as const)
    register({
      name:
        kind === "merge"
          ? "diagram_apply_object_merge"
          : kind === "conversion"
            ? "diagram_apply_object_conversion"
            : "diagram_apply_equivalence_change",
      mode: kind === "equivalence" ? "write" : "destructive",
      description:
        kind === "conversion"
          ? "Commit only a reviewed conversion plan, validating its exact model/profile/source guards. Reject blocked, stale, expired or wrong-kind plans without partial changes. Apply never accepts a replacement document or reruns conversion. Reuse the same requestId after uncertainty. Continue to same-type merge using a fresh merge preview after successful conversion."
          : kind === "merge"
            ? "Commit only an exact reviewed object-merge plan. Rejects unresolved conflicts, expiry, changed model/profile/native inputs and wrong workflow. It does not rerun the planner or a changed query. Canonical native sources use the prepared atomic source transaction. Reuse the SAME requestId after uncertainty; a confirmed source commit remains successful even if projection is pending. Historical snapshots/scenarios stay unchanged. Returns verifiable receipt hashes; complete before/after receipt is separately readable."
            : "Commit an exact reviewed equivalence membership plan. Same requestId is idempotent. Stale inputs require a new preview; no inline re-planning. This changes equivalence assertions and their affected view occurrences, not object identities. Returns the exact receipt reference.",
      request: Schema.Struct({ ...model, planId, requestId }),
      output,
      async run({ modelId, ...input }) {
        return {
          result: appliedSummary(
            await (await objectMergeService(await diagram())).apply(modelId, input, kind),
          ),
        };
      },
    });
  register({
    name: "diagram_get_object_merge_plan",
    description:
      "Read a complete stored merge/equivalence/conversion review in bounded pages. summary gives guards and counts; conflicts/changes/nativeChanges/retainedViewChanges/peerChanges/aliases return whole rows with explicit nextOffset. section=json returns exact public-plan JSON text chunks (offset and limit in JavaScript string code units); concatenate chunks to recover every proposed object/view/source effect, conversion mapping and affected view, and verify planDigest. Private prepared source write payloads are never exposed. Reading does not extend expiry.",
    request: Schema.Struct({
      ...model,
      planId,
      section: Schema.optionalKey(
        Schema.Literals([
          "summary",
          "conflicts",
          "changes",
          "nativeChanges",
          "retainedViewChanges",
          "peerChanges",
          "aliases",
          "nodeChanges",
          "relationshipChanges",
          "affectedViews",
          "resultingEntityIds",
          "mergeGroups",
          "json",
        ]),
      ),
      offset,
      limit,
      maxBytes,
    }),
    output,
    budget,
    async run({ modelId, planId: id, maxBytes: _maxBytes, ...input }) {
      return {
        result: await (await objectMergeService(await diagram())).getPlanPage(modelId, id, {
          ...input,
          ...(input.section === "json" && input.limit === undefined ? { limit: 16_000 } : {}),
        }),
      };
    },
  });
  register({
    name: "diagram_get_object_merge_receipt",
    description:
      "Read the durable outcome for a reviewed object merge or equivalence change. Summary identifies exact original before/after checksums, plan hash, source/projection status and whether native facts changed. section=json pages the complete immutable receipt, including captured before/after states; these are historical command states, not a fresh live model. Null means no confirmed receipt; retry an uncertain apply using the original requestId, never a new ID.",
    request: Schema.Struct({
      ...model,
      requestId,
      section: Schema.optionalKey(Schema.Literals(["summary", "json"])),
      offset,
      limit,
      maxBytes,
    }),
    output,
    budget,
    async run({
      modelId,
      requestId: id,
      section = "summary",
      offset: start = 0,
      limit: size = 16_000,
    }) {
      const receipt = await (await objectMergeService(await diagram())).getReceipt(modelId, id);
      if (!receipt) return { result: { receipt: null } };
      if (section === "summary") return { result: { receipt: receiptSummary(receipt) } };
      const json = JSON.stringify(receipt),
        text = json.slice(start, start + Math.min(size, 100_000));
      return {
        result: {
          requestId: id,
          planId: receipt.planId,
          planDigest: receipt.planDigest,
          section,
          offset: start,
          total: json.length,
          text,
          nextOffset: start + text.length < json.length ? start + text.length : null,
        },
      };
    },
  });
}

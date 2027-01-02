import { randomUUID } from "node:crypto";
import {
  type Diagnostic,
  DomainError,
  type ModelSnapshot,
  type PreparedChangeReceipt,
  type Profile,
} from "../contracts.js";
import { parseDocument, validateDocument } from "../domain.js";
import { SettledDiagramLeaseOwnershipError } from "../dot-local/source-files.js";
import { viewSourceRefreshIds } from "../dynamic-views.js";
import type {
  ObjectConversionPlan as CoreConversionPlan,
  ObjectConversionRequest,
} from "../object-conversion/contracts.js";
import { objectConversionRequestSchema, planObjectConversion } from "../object-conversion/index.js";
import { parseInput } from "../profiles.js";
import type { ModelService } from "../service.js";
import { checksumDocument, FileModelRepository } from "../storage.js";
import { evolutionDigest } from "../view-evolution/state.js";
import type {
  ObjectMergePlan as CorePlan,
  EquivalenceChangeRequest,
  EquivalenceClass,
  ObjectMergeGuard,
  ObjectMergeRequest,
} from "./contracts.js";
import { equivalenceClasses, planEquivalenceChange, planObjectMerge } from "./index.js";
import { ObjectMergeJournal, type ObjectMergeJournalOptions } from "./journal.js";
import type {
  NativePeerMergePreview,
  NativePreparedMerge,
  NativeSourceMergePreview,
  NativeViewMergePreview,
} from "./native-contracts.js";
import {
  type EquivalenceListRequest,
  equivalenceListRequestSchema,
  type ObjectMergeApplyRequest,
  type ObjectMergePlanPageRequest,
  objectMergeApplyRequestSchema,
  objectMergeMemberIdSchema,
  objectMergePlanIdSchema,
  objectMergePlanPageSchema,
  objectMergeRequestIdSchema,
} from "./requests.js";
import { equivalenceChangeRequestSchema, objectMergeRequestSchema } from "./schemas.js";

export interface ObjectMergePlan extends CorePlan {
  planId: string;
  modelId: string;
  baseRevision: number;
  baseChecksum: string;
  profileDigest: string;
  planDigest: string;
  proposedChecksum: string;
  createdAt: string;
  expiresAt: string;
  canApply: boolean;
  before: ModelSnapshot;
  native: boolean;
  nativeChanges?: NativeSourceMergePreview[];
  retainedViewChanges?: NativeViewMergePreview[];
  peerChanges?: NativePeerMergePreview[];
}
export type ObjectConversionPlan = ObjectMergePlan & CoreConversionPlan;
export interface ObjectMergeProjection {
  status: "fresh" | "pending" | "unknown";
  revision?: number;
  checksum?: string;
  code?: string;
}
export interface ObjectMergeReceipt {
  version: 1;
  kind: CorePlan["kind"];
  modelId: string;
  planId: string;
  planDigest: string;
  requestId: string;
  payloadHash: string;
  baseRevision: number;
  baseChecksum: string;
  revision: number;
  checksum: string;
  recordedAt: string;
  native: boolean;
  before: ModelSnapshot;
  after: ModelSnapshot;
  projection?: ObjectMergeProjection;
  sourceReceipt?: unknown;
}
export interface ObjectMergeApplyResult {
  before: ModelSnapshot;
  snapshot: ModelSnapshot;
  receipt: ObjectMergeReceipt;
  replayed: boolean;
  native: boolean;
  projection?: ObjectMergeProjection;
}
export interface NativeObjectMergeAdapter {
  prepareObjectMerge(
    modelId: string,
    request: ObjectMergeRequest,
  ): Promise<{
    plan: CorePlan & Pick<ObjectMergePlan, "nativeChanges" | "retainedViewChanges" | "peerChanges">;
    prepared?: NativePreparedMerge;
    proposedChecksum?: string;
  }>;
  checkPreparedObjectMergePublication?(
    modelId: string,
    prepared: NativePreparedMerge,
  ): Promise<void>;
  applyPreparedObjectMerge(
    modelId: string,
    request: { prepared: NativePreparedMerge; planId: string; requestId: string },
  ): Promise<{
    before: ModelSnapshot;
    snapshot?: ModelSnapshot;
    receipt: { revision: number; checksum: string };
    replayed: boolean;
    projection: ObjectMergeProjection;
  }>;
}
export interface ObjectMergeServiceOptions extends ObjectMergeJournalOptions {
  planTtlMs?: number;
  nativeAdapter?: NativeObjectMergeAdapter;
}
type Preparation =
  | { kind: "snapshot" }
  | { kind: "operations"; changeSetId: string }
  | { kind: "native"; value: NativePreparedMerge }
  | { kind: "noop" }
  | { kind: "blocked" };
interface StoredPlan {
  version: 1;
  plan: ObjectMergePlan;
  preparation: Preparation;
}
interface MergeIntent {
  version: 1;
  modelId: string;
  requestId: string;
  payloadHash: string;
  durableRequestId: string;
  stored: StoredPlan;
  recordedAt: string;
  reservedReceiptBytes: number;
}
export interface EquivalenceClassList {
  modelId: string;
  revision: number;
  checksum: string;
  profileDigest: string;
  classes: EquivalenceClass[];
  total: number;
  offset: number;
  nextOffset: number | null;
}
export interface EquivalenceClassDetails {
  modelId: string;
  revision: number;
  checksum: string;
  profileDigest: string;
  requestedMemberId: string;
  class: EquivalenceClass;
}
export const objectMergePlanDigest = (plan: ObjectMergePlan): string =>
  evolutionDigest({ ...plan, planDigest: undefined });
const diagnostic = (code: string, message: string): Diagnostic => ({
  code,
  message,
  severity: "error",
  elementIds: [],
});
const conflict = () =>
  new DomainError(
    "CONFLICT",
    "The model or vocabulary changed after this plan was reviewed. Reload and preview again.",
    [],
    409,
  );

/** Exact reviewed plans shared by UI and MCP. Applying never calls either semantic planner. */
export class ObjectMergeService {
  readonly journal: ObjectMergeJournal;
  private readonly now: () => number;
  private readonly flights = new Map<
    string,
    { payloadHash: string; promise: Promise<ObjectMergeApplyResult> }
  >();
  constructor(
    readonly models: ModelService,
    readonly options: ObjectMergeServiceOptions,
  ) {
    this.journal = new ObjectMergeJournal(options);
    this.now = options.now ?? Date.now;
    if (
      options.planTtlMs !== undefined &&
      (!Number.isSafeInteger(options.planTtlMs) || options.planTtlMs < 1)
    )
      throw new DomainError(
        "OBJECT_MERGE_CONFIG_INVALID",
        "Plan lifetime must be a positive safe integer.",
      );
  }
  private assertGuard(snapshot: ModelSnapshot, request: ObjectMergeGuard): void {
    if (
      snapshot.document.revision !== request.expectedRevision ||
      snapshot.checksum !== request.expectedChecksum
    )
      throw conflict();
  }
  private async observe(modelId: string) {
    const snapshot = await this.models.getModel(modelId),
      profile = this.models.getModelProfile(snapshot.document);
    return { snapshot, profile, profileDigest: evolutionDigest(profile) };
  }
  async listClasses(
    modelId: string,
    input: EquivalenceListRequest = {},
  ): Promise<EquivalenceClassList> {
    const request = parseInput(
      equivalenceListRequestSchema,
      input,
      "OBJECT_MERGE_INVALID",
      "Invalid class-list request.",
    );
    const { snapshot, profile, profileDigest } = await this.observe(modelId);
    const classes = equivalenceClasses(snapshot.document, profile, {
      includeSingletons: request.includeSingletons,
    });
    const page = classes.slice(request.offset, request.offset + request.limit);
    return {
      modelId,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      profileDigest,
      classes: page,
      total: classes.length,
      offset: request.offset,
      nextOffset:
        request.offset + page.length < classes.length ? request.offset + page.length : null,
    };
  }
  async getClass(modelId: string, memberId: string): Promise<EquivalenceClassDetails> {
    const id = parseInput(
      objectMergeMemberIdSchema,
      memberId,
      "OBJECT_MERGE_INVALID",
      "Choose a valid object identity.",
    );
    const { snapshot, profile, profileDigest } = await this.observe(modelId);
    const found = equivalenceClasses(snapshot.document, profile, {
      memberId: id,
      includeSingletons: true,
    })[0];
    if (!found)
      throw new DomainError(
        "OBJECT_MERGE_MEMBER_MISSING",
        "This object or its surviving identity is unavailable in the loaded model.",
        [],
        404,
      );
    return {
      modelId,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      profileDigest,
      requestedMemberId: id,
      class: found,
    };
  }
  async previewEquivalence(
    modelId: string,
    input: EquivalenceChangeRequest,
  ): Promise<ObjectMergePlan> {
    const request = parseInput(
      equivalenceChangeRequestSchema,
      input,
      "OBJECT_MERGE_INVALID",
      "Invalid equivalence change request.",
    );
    await this.models.repository.assertEvolutionArtifactWrite?.(modelId);
    const { snapshot, profile } = await this.observe(modelId);
    this.assertGuard(snapshot, request);
    return this.remember(
      snapshot,
      profile,
      planEquivalenceChange(snapshot.document, profile, request),
    );
  }
  async previewMerge(modelId: string, input: ObjectMergeRequest): Promise<ObjectMergePlan> {
    const request = parseInput(
      objectMergeRequestSchema,
      input,
      "OBJECT_MERGE_INVALID",
      "Invalid object merge request.",
    );
    await this.models.repository.assertEvolutionArtifactWrite?.(modelId);
    const observed = await this.observe(modelId);
    this.assertGuard(observed.snapshot, request);
    if (this.options.nativeAdapter) {
      const prepared = await this.options.nativeAdapter.prepareObjectMerge(modelId, request);
      const before = prepared.prepared?.before ?? observed.snapshot;
      this.assertGuard(before, request);
      return this.remember(
        before,
        this.models.getModelProfile(before.document),
        prepared.plan,
        prepared,
      );
    }
    return this.remember(
      observed.snapshot,
      observed.profile,
      planObjectMerge(observed.snapshot.document, observed.profile, request),
    );
  }
  async previewConversion(
    modelId: string,
    input: ObjectConversionRequest,
  ): Promise<ObjectConversionPlan> {
    const request = parseInput(
      objectConversionRequestSchema,
      input,
      "OBJECT_CONVERSION_INVALID",
      "Invalid node conversion request.",
    );
    await this.models.repository.assertEvolutionArtifactWrite?.(modelId);
    const { snapshot, profile } = await this.observe(modelId);
    this.assertGuard(snapshot, request);
    const core = planObjectConversion(snapshot.document, profile, request);
    // Authored conversions use the exact prepared snapshot writer. Source-owned
    // objects remain unchanged; their type cannot be changed through projections.
    return (await this.remember(snapshot, profile, core)) as ObjectConversionPlan;
  }
  private async remember(
    before: ModelSnapshot,
    profile: Profile,
    core: CorePlan,
    native?: { prepared?: NativePreparedMerge; proposedChecksum?: string },
  ): Promise<ObjectMergePlan> {
    const now = this.now(),
      candidate = structuredClone(native?.prepared?.proposed.document ?? core.proposed);
    // File storage serializes the parsed document. Freeze that ordering before computing its byte checksum.
    const proposed = native?.prepared || !core.valid ? candidate : parseDocument(candidate);
    proposed.revision = before.document.revision + (core.changed ? 1 : 0);
    const plan: ObjectMergePlan = {
      ...structuredClone(core),
      proposed,
      planId: `${core.kind}-${randomUUID()}`,
      modelId: before.document.id,
      baseRevision: before.document.revision,
      baseChecksum: before.checksum,
      profileDigest: evolutionDigest(profile),
      planDigest: "",
      proposedChecksum:
        native?.proposedChecksum ??
        native?.prepared?.proposed.checksum ??
        (core.changed ? checksumDocument(proposed) : before.checksum),
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + (this.options.planTtlMs ?? 15 * 60_000)).toISOString(),
      canApply: false,
      before: structuredClone(before),
      native: native !== undefined,
    };
    let preparation: Preparation = { kind: "blocked" };
    const block = (code: string, message: string) => {
      plan.valid = false;
      plan.diagnostics.push(diagnostic(code, message));
    };
    if (plan.valid && plan.unresolvedConflictIds.length)
      block(
        "OBJECT_MERGE_UNRESOLVED",
        "Resolve every declared conflict before applying this plan.",
      );
    if (plan.valid) {
      const errors = validateDocument(proposed, profile).filter(
        (item) => item.severity === "error",
      );
      if (errors.length) {
        plan.valid = false;
        plan.diagnostics.push(...errors);
      }
    }
    if (plan.valid && !plan.changed) {
      if (evolutionDigest(proposed) !== evolutionDigest(before.document))
        block(
          "OBJECT_MERGE_PLAN_INVALID",
          "A no-change plan must preserve the complete observed model.",
        );
      else preparation = { kind: "noop" };
    } else if (plan.valid && native !== undefined) {
      if (!native.prepared)
        block(
          "OBJECT_MERGE_NATIVE_UNPREPARED",
          "The source adapter did not produce an exact atomic prepared transaction. Inspect the native blockers.",
        );
      else if (
        native.prepared.profileDigest !== plan.profileDigest ||
        evolutionDigest(native.prepared.proposed.document) !== evolutionDigest(proposed)
      )
        block(
          "OBJECT_MERGE_PREVIEW_DIVERGED",
          "The frozen source transaction differs from the reviewed model or vocabulary. Prepare again.",
        );
      else {
        preparation = { kind: "native", value: structuredClone(native.prepared) };
        plan.proposedChecksum = native.proposedChecksum ?? native.prepared.proposed.checksum;
      }
    } else if (
      plan.valid &&
      this.models.repository.prepareChanges &&
      this.models.repository.applyPreparedChanges
    ) {
      if (viewSourceRefreshIds(plan.operations).length)
        block(
          "OBJECT_MERGE_QUERY_REEVALUATION",
          "A merge plan may restore exact saved sources but cannot reevaluate a derived query during apply.",
        );
      else {
        const prepared = await this.models.prepareReviewedSnapshot(plan.modelId, {
          before: plan.before,
          proposed,
          profileDigest: plan.profileDigest,
          operations: plan.operations,
        });
        if (!prepared.valid || !prepared.changeSet) {
          plan.valid = false;
          plan.diagnostics.push(...prepared.diagnostics);
        } else if (prepared.changeSet.proposedRevision !== proposed.revision)
          block(
            "OBJECT_MERGE_PREVIEW_DIVERGED",
            "The prepared result differs from the complete preview. Refresh and prepare again.",
          );
        else {
          preparation = { kind: "operations", changeSetId: prepared.changeSet.id };
          plan.proposedChecksum = prepared.changeSet.proposedChecksum;
          plan.expiresAt = new Date(
            Math.min(Date.parse(plan.expiresAt), Date.parse(prepared.changeSet.expiresAt)),
          ).toISOString();
        }
      }
    } else if (plan.valid && this.models.repository instanceof FileModelRepository)
      preparation = { kind: "snapshot" };
    else if (plan.valid)
      block(
        "OBJECT_MERGE_PREPARED_UNAVAILABLE",
        "This repository has no supported exact prepared merge writer.",
      );
    plan.canApply = plan.valid && preparation.kind !== "blocked";
    plan.planDigest = objectMergePlanDigest(plan);
    await this.journal.write("plan", plan.modelId, plan.planId, {
      version: 1,
      plan,
      preparation,
    } satisfies StoredPlan);
    return structuredClone(plan);
  }
  private validateStored(
    stored: StoredPlan | undefined,
    modelId: string,
    planId: string,
  ): StoredPlan {
    if (!stored)
      throw new DomainError(
        "OBJECT_MERGE_PLAN_MISSING",
        "The complete review plan is unavailable or was evicted. Preview again.",
        [],
        404,
      );
    const plan = stored.plan;
    if (
      stored.version !== 1 ||
      !plan ||
      plan.modelId !== modelId ||
      plan.planId !== planId ||
      plan.before?.document?.id !== modelId ||
      plan.proposed?.id !== modelId ||
      plan.before.checksum !== plan.baseChecksum ||
      plan.before.document.revision !== plan.baseRevision ||
      objectMergePlanDigest(plan) !== plan.planDigest ||
      !Number.isFinite(Date.parse(plan.expiresAt))
    )
      throw new DomainError(
        "OBJECT_MERGE_PLAN_INVALID",
        "The stored plan failed identity, guard, or integrity validation.",
        [],
        409,
      );
    return stored;
  }
  async getPlan(modelId: string, planId: string): Promise<ObjectMergePlan> {
    parseInput(objectMergePlanIdSchema, planId, "OBJECT_MERGE_INVALID", "Invalid plan identity.");
    return structuredClone(
      this.validateStored(
        await this.journal.read<StoredPlan>("plan", modelId, planId),
        modelId,
        planId,
      ).plan,
    );
  }
  async getPlanPage(
    modelId: string,
    planId: string,
    input: ObjectMergePlanPageRequest = {},
  ): Promise<Record<string, unknown>> {
    const request = parseInput(
      objectMergePlanPageSchema,
      input,
      "OBJECT_MERGE_INVALID",
      "Invalid plan-page request.",
    );
    const plan = await this.getPlan(modelId, planId);
    const conversion = plan.kind === "conversion" ? (plan as ObjectConversionPlan) : undefined;
    const metadata = {
      planId,
      modelId,
      kind: plan.kind,
      planDigest: plan.planDigest,
      baseRevision: plan.baseRevision,
      baseChecksum: plan.baseChecksum,
      proposedChecksum: plan.proposedChecksum,
      profileDigest: plan.profileDigest,
      createdAt: plan.createdAt,
      expiresAt: plan.expiresAt,
      valid: plan.valid,
      changed: plan.changed,
      canApply: plan.canApply,
      native: plan.native,
    };
    if (request.section === "summary")
      return {
        ...metadata,
        groups: plan.groups,
        counts: {
          conflicts: plan.conflicts.length,
          unresolved: plan.unresolvedConflictIds.length,
          changes: plan.changes.length,
          entities: Object.keys(plan.entityAliases).length,
          relationships: Object.keys(plan.relationshipAliases).length,
          views: conversion?.affectedViews.length ?? Object.keys(plan.occurrenceAliases).length,
          nativeChanges: plan.nativeChanges?.length ?? 0,
          retainedViewChanges: plan.retainedViewChanges?.length ?? 0,
          peerChanges: plan.peerChanges?.length ?? 0,
        },
        warnings: plan.warnings,
        diagnostics: plan.diagnostics,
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
        reviewComplete:
          plan.conflicts.length === 0 &&
          plan.changes.length === 0 &&
          !plan.nativeChanges?.length &&
          !plan.retainedViewChanges?.length &&
          !plan.peerChanges?.length,
      };
    if (request.section === "json") {
      const json = JSON.stringify(plan),
        limit = Math.min(request.limit, 100_000),
        text = json.slice(request.offset, request.offset + limit);
      return {
        ...metadata,
        section: "json",
        offset: request.offset,
        total: json.length,
        text,
        nextOffset:
          request.offset + text.length < json.length ? request.offset + text.length : null,
        unit: "JavaScript string code units; concatenate text chunks in offset order and parse JSON to verify planDigest",
      };
    }
    const rows: unknown[] =
      request.section === "conflicts"
        ? plan.conflicts
        : request.section === "changes"
          ? plan.changes
          : request.section === "nativeChanges"
            ? (plan.nativeChanges ?? [])
            : request.section === "retainedViewChanges"
              ? (plan.retainedViewChanges ?? [])
              : request.section === "peerChanges"
                ? (plan.peerChanges ?? [])
                : request.section === "nodeChanges"
                  ? (conversion?.nodeChanges ?? [])
                  : request.section === "relationshipChanges"
                    ? (conversion?.relationshipChanges ?? [])
                    : request.section === "affectedViews"
                      ? (conversion?.affectedViews ?? [])
                      : request.section === "resultingEntityIds"
                        ? (conversion?.resultingEntityIds ?? [])
                        : request.section === "mergeGroups"
                          ? (conversion?.mergeGroups ?? [])
                          : [
                              ...Object.entries(plan.entityAliases).map(([from, to]) => ({
                                kind: "entity",
                                from,
                                to,
                              })),
                              ...Object.entries(plan.relationshipAliases).map(([from, to]) => ({
                                kind: "relationship",
                                from,
                                to,
                              })),
                              ...Object.entries(plan.occurrenceAliases).flatMap(([viewId, kinds]) =>
                                ["nodes", "edges"].flatMap((kind) =>
                                  Object.entries(kinds[kind as "nodes" | "edges"]).map(
                                    ([from, to]) => ({
                                      kind: "occurrence",
                                      viewId,
                                      collection: kind,
                                      from,
                                      to,
                                    }),
                                  ),
                                ),
                              ),
                            ];
    const page = rows.slice(request.offset, request.offset + Math.min(100, request.limit));
    return {
      ...metadata,
      section: request.section,
      rows: page,
      total: rows.length,
      offset: request.offset,
      nextOffset: request.offset + page.length < rows.length ? request.offset + page.length : null,
    };
  }
  private validateReceipt(
    receipt: ObjectMergeReceipt,
    modelId: string,
    requestId: string,
  ): ObjectMergeReceipt {
    if (
      receipt.version !== 1 ||
      receipt.modelId !== modelId ||
      receipt.requestId !== requestId ||
      receipt.before?.document?.id !== modelId ||
      receipt.after?.document?.id !== modelId ||
      receipt.baseChecksum !== receipt.before.checksum ||
      receipt.checksum !== receipt.after.checksum ||
      receipt.baseRevision !== receipt.before.document.revision ||
      receipt.revision !== receipt.after.document.revision
    )
      throw new DomainError(
        "OBJECT_MERGE_RECORD_INVALID",
        "The stored receipt failed identity or state validation.",
        [],
        409,
      );
    parseDocument(receipt.before.document);
    parseDocument(receipt.after.document);
    return receipt;
  }
  async getReceipt(modelId: string, requestId: string): Promise<ObjectMergeReceipt | null> {
    parseInput(
      objectMergeRequestIdSchema,
      requestId,
      "OBJECT_MERGE_INVALID",
      "Invalid request identity.",
    );
    const receipt = await this.journal.read<ObjectMergeReceipt>("receipt", modelId, requestId);
    return receipt ? structuredClone(this.validateReceipt(receipt, modelId, requestId)) : null;
  }
  async apply(
    modelId: string,
    input: ObjectMergeApplyRequest,
    kind?: CorePlan["kind"],
  ): Promise<ObjectMergeApplyResult> {
    const request = parseInput(
      objectMergeApplyRequestSchema,
      input,
      "OBJECT_MERGE_INVALID",
      "Invalid reviewed apply request.",
    );
    await this.models.repository.assertEvolutionArtifactWrite?.(modelId);
    const key = JSON.stringify([modelId, request.requestId]),
      payloadHash = evolutionDigest({ modelId, planId: request.planId });
    const active = this.flights.get(key);
    if (active) {
      if (active.payloadHash !== payloadHash)
        throw new DomainError(
          "OBJECT_MERGE_REQUEST_REUSED",
          "This request ID belongs to a different plan.",
          [],
          409,
        );
      return active.promise.then((result) => {
        if (kind && result.receipt.kind !== kind)
          throw new DomainError(
            "OBJECT_MERGE_PLAN_KIND",
            "Use the apply action matching this reviewed plan.",
            [],
            409,
          );
        return { ...structuredClone(result), replayed: true };
      });
    }
    const promise = this.journal
      .lock(`apply:${modelId}`, () => this.applyOnce(modelId, request, payloadHash, kind))
      .finally(() => this.flights.delete(key));
    this.flights.set(key, { payloadHash, promise });
    return promise;
  }
  private result(receipt: ObjectMergeReceipt, replayed: boolean): ObjectMergeApplyResult {
    return {
      before: structuredClone(receipt.before),
      snapshot: structuredClone(receipt.after),
      receipt: structuredClone(receipt),
      replayed,
      native: receipt.native,
      ...(receipt.projection ? { projection: structuredClone(receipt.projection) } : {}),
    };
  }
  private async applyOnce(
    modelId: string,
    request: ObjectMergeApplyRequest,
    payloadHash: string,
    kind?: CorePlan["kind"],
  ): Promise<ObjectMergeApplyResult> {
    const receipt = await this.getReceipt(modelId, request.requestId);
    if (receipt) {
      if (receipt.payloadHash !== payloadHash)
        throw new DomainError(
          "OBJECT_MERGE_REQUEST_REUSED",
          "This request ID belongs to a different reviewed plan.",
          [],
          409,
        );
      if (kind && receipt.kind !== kind)
        throw new DomainError(
          "OBJECT_MERGE_PLAN_KIND",
          "Use the apply action matching this reviewed plan.",
          [],
          409,
        );
      await this.journal.settleReceipt(modelId, request.requestId, receipt);
      return this.result(receipt, true);
    }
    const prior = await this.journal.read<MergeIntent>("intent", modelId, request.requestId);
    if (prior) {
      if (
        prior.version !== 1 ||
        prior.modelId !== modelId ||
        prior.requestId !== request.requestId ||
        prior.payloadHash !== payloadHash
      )
        throw new DomainError(
          "OBJECT_MERGE_REQUEST_REUSED",
          "This request ID belongs to a different pending plan.",
          [],
          409,
        );
      this.validateStored(prior.stored, modelId, request.planId);
      if (kind && prior.stored.plan.kind !== kind)
        throw new DomainError(
          "OBJECT_MERGE_PLAN_KIND",
          "Use the apply action matching this reviewed plan.",
          [],
          409,
        );
      return this.commit(prior, true);
    }
    const stored = this.validateStored(
        await this.journal.read<StoredPlan>("plan", modelId, request.planId),
        modelId,
        request.planId,
      ),
      plan = stored.plan;
    if (kind && plan.kind !== kind)
      throw new DomainError(
        "OBJECT_MERGE_PLAN_KIND",
        "Use the apply action matching this reviewed plan.",
        [],
        409,
      );
    if (Date.parse(plan.expiresAt) <= this.now())
      throw new DomainError(
        "OBJECT_MERGE_PLAN_EXPIRED",
        "This reviewed plan expired. Preview again.",
        [],
        409,
      );
    if (
      !plan.valid ||
      !plan.canApply ||
      stored.preparation.kind === "blocked" ||
      plan.unresolvedConflictIds.length
    )
      throw new DomainError(
        "OBJECT_MERGE_BLOCKED",
        "Resolve the reported conflicts and blockers in a new preview before applying.",
        plan.diagnostics,
        409,
      );
    const current = await this.observe(modelId);
    this.assertGuard(current.snapshot, {
      expectedRevision: plan.baseRevision,
      expectedChecksum: plan.baseChecksum,
    });
    if (current.profileDigest !== plan.profileDigest) throw conflict();
    if (stored.preparation.kind === "native")
      await this.options.nativeAdapter?.checkPreparedObjectMergePublication?.(
        modelId,
        stored.preparation.value,
      );
    const intent: MergeIntent = {
      version: 1,
      modelId,
      requestId: request.requestId,
      payloadHash,
      durableRequestId: `object-merge-${evolutionDigest([modelId, request.requestId])}`,
      stored,
      recordedAt: new Date(this.now()).toISOString(),
      reservedReceiptBytes: 0,
    };
    // Reserve the maximum bounded record, including native receipts and projection
    // metadata, before any canonical mutation can consume storage capacity.
    intent.reservedReceiptBytes = this.journal.maxEntryBytes;
    await this.journal.write("intent", modelId, request.requestId, intent);
    return this.commit(intent, false);
  }
  private receiptFor(
    intent: MergeIntent,
    after: ModelSnapshot,
    sourceReceipt?: unknown,
    projection?: ObjectMergeProjection,
  ): ObjectMergeReceipt {
    const plan = intent.stored.plan;
    return {
      version: 1,
      kind: plan.kind,
      modelId: plan.modelId,
      planId: plan.planId,
      planDigest: plan.planDigest,
      requestId: intent.requestId,
      payloadHash: intent.payloadHash,
      baseRevision: plan.baseRevision,
      baseChecksum: plan.baseChecksum,
      revision: after.document.revision,
      checksum: after.checksum,
      recordedAt: intent.recordedAt,
      native: plan.native,
      before: structuredClone(plan.before),
      after: structuredClone(after),
      ...(sourceReceipt ? { sourceReceipt } : {}),
      ...(projection ? { projection } : {}),
    };
  }
  private async commit(intent: MergeIntent, recovering: boolean): Promise<ObjectMergeApplyResult> {
    const { plan, preparation } = intent.stored;
    let after: ModelSnapshot, sourceReceipt: unknown, projection: ObjectMergeProjection | undefined;
    if (preparation.kind === "native") {
      if (!this.options.nativeAdapter)
        throw new DomainError(
          "OBJECT_MERGE_NATIVE_UNAVAILABLE",
          "The exact native writer is unavailable. Restore the source adapter and retry this request ID.",
          [],
          409,
        );
      const applied = await this.models.withMandatoryWrite(plan.modelId, () =>
        this.options.nativeAdapter!.applyPreparedObjectMerge(plan.modelId, {
          prepared: preparation.value,
          planId: plan.planId,
          requestId: intent.durableRequestId,
        }),
      );
      if (
        applied.receipt.checksum !== plan.proposedChecksum ||
        applied.receipt.revision !== plan.proposed.revision ||
        applied.before.checksum !== plan.baseChecksum
      )
        throw new DomainError(
          "OBJECT_MERGE_OUTCOME_UNKNOWN",
          "The native receipt differs from the reviewed transaction. Inspect this request before any further merge.",
          [],
          503,
        );
      sourceReceipt = applied.receipt;
      projection = applied.projection;
      after =
        applied.snapshot &&
        applied.snapshot.checksum === plan.proposedChecksum &&
        evolutionDigest(applied.snapshot.document) === evolutionDigest(plan.proposed)
          ? applied.snapshot
          : {
              document: structuredClone(plan.proposed),
              checksum: plan.proposedChecksum,
              persistence: {
                source: "committed",
                index: projection.status === "fresh" ? "fresh" : "pending",
              },
            };
      recovering ||= applied.replayed;
    } else if (preparation.kind === "operations") {
      const applied = await this.models.applyReviewedSnapshotChanges(
        plan.modelId,
        { changeSetId: preparation.changeSetId, requestId: intent.durableRequestId },
        {
          before: plan.before,
          proposed: plan.proposed,
          profileDigest: plan.profileDigest,
          operations: plan.operations,
        },
      );
      if (
        applied.receipt.checksum !== plan.proposedChecksum ||
        applied.receipt.revision !== plan.proposed.revision
      )
        throw new DomainError(
          "OBJECT_MERGE_OUTCOME_UNKNOWN",
          "The prepared receipt differs from the reviewed result. Inspect this request before any further merge.",
          [],
          503,
        );
      sourceReceipt = applied.receipt satisfies PreparedChangeReceipt;
      projection = applied.projection;
      after = {
        document: structuredClone(plan.proposed),
        checksum: plan.proposedChecksum,
        persistence: {
          source: "committed",
          index: projection.status === "fresh" ? "fresh" : "pending",
        },
      };
      recovering ||= applied.replayed;
    } else if (preparation.kind === "snapshot" || preparation.kind === "noop") {
      const current = await this.observe(plan.modelId);
      if (
        recovering &&
        current.snapshot.checksum === plan.proposedChecksum &&
        evolutionDigest(current.snapshot.document) === evolutionDigest(plan.proposed)
      )
        after = { document: structuredClone(plan.proposed), checksum: plan.proposedChecksum };
      else {
        if (
          current.snapshot.checksum !== plan.baseChecksum ||
          current.snapshot.document.revision !== plan.baseRevision
        ) {
          if (recovering)
            throw new DomainError(
              "OBJECT_MERGE_OUTCOME_UNKNOWN",
              "An interrupted merge has no receipt and the current model differs from both reviewed states. Inspect its outcome; do not submit a new request ID.",
              [],
              503,
            );
          throw conflict();
        }
        if (current.profileDigest !== plan.profileDigest) throw conflict();
        after =
          preparation.kind === "noop"
            ? structuredClone(plan.before)
            : await this.models.commitReviewedSnapshot(plan.modelId, {
                before: plan.before,
                proposed: plan.proposed,
                profileDigest: plan.profileDigest,
              });
        if (
          after.checksum !== plan.proposedChecksum ||
          evolutionDigest(after.document) !== evolutionDigest(plan.proposed)
        )
          throw new DomainError(
            "OBJECT_MERGE_OUTCOME_UNKNOWN",
            "The committed result differs from its reviewed state. Inspect this request before retrying.",
            [],
            503,
          );
      }
    } else
      throw new DomainError(
        "OBJECT_MERGE_BLOCKED",
        "This plan has no applicable prepared transaction.",
        [],
        409,
      );
    const receipt = this.receiptFor(intent, after, sourceReceipt, projection);
    try {
      await this.journal.write("receipt", plan.modelId, intent.requestId, receipt);
    } catch (error) {
      if (error instanceof SettledDiagramLeaseOwnershipError) throw error;
      throw new DomainError(
        "OBJECT_MERGE_OUTCOME_UNKNOWN",
        "The merge committed but its recovery receipt could not be confirmed. Retry only with the same request ID to recover the outcome.",
        error instanceof DomainError ? error.details : [],
        503,
      );
    }
    return this.result(receipt, recovering);
  }
}

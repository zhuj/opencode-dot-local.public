import { createHash } from "node:crypto";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject, StoredObject } from "../../lib/types.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { storageFilesystemOptions } from "../../storage-paths.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { ScenarioAcceptanceCriteriaSchema } from "../structree/schemas/scenario.ts";
import {
  type AcceptanceItemInput,
  AcceptanceItemInputSchema,
  acceptanceRevision,
  uniqueEntryIds,
  type VerificationCriterion,
  type VerificationObservation,
  VerificationObservationSchema,
} from "./contracts.ts";

export type VerificationFreshness = "current" | "stale" | "unknown";
export interface VerificationReason {
  readonly code: string;
  readonly message: string;
  readonly path?: string;
  readonly criterion?: { readonly type: VerificationCriterion["type"]; readonly id: string };
}
export interface CurrentCriterion {
  readonly type: VerificationCriterion["type"];
  readonly id: string;
  readonly revision: string | null;
  readonly state: "current" | "retired" | "unknown";
  readonly reasons: readonly VerificationReason[];
  readonly source?: { readonly path: string; readonly checksum: string };
}
export interface VerificationFileState {
  readonly state: "read" | "missing" | "unreadable" | "unconfigured" | "omitted" | "changed";
  readonly checksum?: string;
}
export interface VerificationEvaluationContext {
  readonly criteria: readonly CurrentCriterion[];
  readonly files: ReadonlyMap<string, VerificationFileState>;
}
export interface ObservationCriterionAssessment {
  readonly type: VerificationCriterion["type"];
  readonly id: string;
  readonly revision: string;
  readonly freshness: VerificationFreshness;
  readonly reasons: readonly VerificationReason[];
}
export interface VerificationObservationAssessment {
  readonly id: string;
  readonly kind: VerificationObservation["kind"];
  readonly state: VerificationObservation["state"];
  readonly recordedAt: string;
  readonly freshness: VerificationFreshness;
  readonly reasons: readonly VerificationReason[];
  readonly criteria: readonly ObservationCriterionAssessment[];
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Readonly<Record<string, unknown>>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}

/** Evidence/review append operations and bookkeeping timestamps do not alter a criterion's contract. */
export function criterionContractRevision(stored: StoredObject): string {
  if (stored.type !== "scenario_acceptance_criteria")
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Criterion revisions require a canonical scenario acceptance criterion.",
    );
  const object = stored.object as typeof stored.object & { readonly relations?: unknown };
  return createHash("sha256")
    .update(
      stableJson({
        type: stored.type,
        id: object.id,
        title: object.title,
        description: object.description,
        body: stored.body,
        relations: object.relations ?? null,
      }),
      "utf8",
    )
    .digest("hex");
}

export function withAcceptanceItems(
  item: WorkItem,
  items: readonly AcceptanceItemInput[],
  mode: "convert" | "revise" = "revise",
): WorkItem {
  if (
    items.length > 50 ||
    !uniqueEntryIds(items) ||
    items.some((criterion) => !Schema.is(AcceptanceItemInputSchema)(criterion))
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Acceptance requires at most 50 nonblank conditions with unique stable identifiers.",
    );
  if (mode === "convert") {
    if (item.acceptanceItems !== undefined)
      throw new FrameworkError(
        "ALREADY_IDENTIFIED",
        "Acceptance already has stable identities; use revise to change its contract.",
      );
    if (
      items.length !== item.acceptance.length ||
      items.some((criterion, index) => criterion.text !== item.acceptance[index])
    )
      throw new FrameworkError(
        "CONVERSION_MISMATCH",
        "Conversion assigns identities to the existing conditions without rewriting or reordering their text.",
      );
  }
  return {
    ...item,
    acceptance: items.map((criterion) => criterion.text),
    acceptanceItems: items.map((criterion) => ({
      ...criterion,
      revision: acceptanceRevision(criterion.text),
    })),
  };
}

function criterionKey(criterion: { readonly type: string; readonly id: string }): string {
  return `${criterion.type}:${criterion.type === "work_acceptance" ? criterion.id : criterion.id.toLowerCase()}`;
}

function validateObservation(value: VerificationObservation): VerificationObservation {
  try {
    return Schema.decodeUnknownSync(VerificationObservationSchema, { onExcessProperty: "error" })(
      value,
    );
  } catch (cause) {
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Verification observations must satisfy the typed scope and provenance schema.",
      {},
      { cause },
    );
  }
}

/** Existing observations remain historical records; a correction uses a distinct entry ID. */
export function appendVerificationObservation(
  item: WorkItem,
  input: VerificationObservation,
): WorkItem {
  const decoded = validateObservation(input);
  const observation: VerificationObservation = {
    ...decoded,
    criteria: decoded.criteria.map((criterion) =>
      criterion.type === "work_acceptance"
        ? criterion
        : { ...criterion, id: criterion.id.toLowerCase() },
    ),
  };
  const previous = item.verificationObservations?.find((entry) => entry.id === observation.id);
  if (previous) {
    if (stableJson(previous) === stableJson(observation)) return item;
    throw new FrameworkError(
      "ENTRY_CONFLICT",
      "An observation ID already names different historical evidence; append a new ID for the correction.",
    );
  }
  for (const criterion of observation.criteria) {
    if (criterion.type === "work_acceptance") {
      const current = item.acceptanceItems?.find((candidate) => candidate.id === criterion.id);
      if (!current)
        throw new FrameworkError(
          "UNKNOWN_CRITERION",
          "Convert legacy acceptance to explicit stable identities before recording scoped observations.",
          { criterion },
        );
      if (current.revision !== criterion.revision)
        throw new FrameworkError(
          "CRITERION_REVISION_CONFLICT",
          "The acceptance condition changed before this observation was recorded.",
          { criterion },
        );
    } else if (
      !item.intentRefs?.some(
        (reference) =>
          ["implements", "verifies"].includes(reference.role) &&
          reference.target.type === criterion.type &&
          reference.target.id.toLowerCase() === criterion.id,
      )
    ) {
      throw new FrameworkError(
        "UNLINKED_CRITERION",
        "Canonical criterion observations require an explicit implements/verifies work reference.",
        { criterion },
      );
    }
  }
  return {
    ...item,
    verificationObservations: [...(item.verificationObservations ?? []), observation],
  };
}

async function readCriterion(
  facade: ObjectFacade,
  id: string,
  signal?: AbortSignal,
): Promise<CurrentCriterion> {
  const target = { type: "scenario_acceptance_criteria" as const, id: id.toLowerCase() };
  const unknown = (code: string, message: string): CurrentCriterion => ({
    ...target,
    revision: null,
    state: "unknown",
    reasons: [{ code, message, criterion: target }],
  });
  if (
    !facade.definitions.some(
      (definition) =>
        definition.name === target.type && definition.schema === ScenarioAcceptanceCriteriaSchema,
    )
  )
    return unknown(
      "UNSUPPORTED_CRITERION",
      "This host does not register the canonical criterion schema.",
    );
  try {
    const stored = await facade.get(target.type, target.id, signal);
    if (stored.partial)
      return unknown("PARTIAL_CRITERION", "The criterion source is partial or invalid.");
    if (stored.assurance)
      return unknown("UNVERIFIED_CRITERION", "The criterion source identity is not verified.");
    if (!Schema.is(ScenarioAcceptanceCriteriaSchema)(stored.object))
      return unknown(
        "INVALID_CRITERION",
        "The source does not satisfy the canonical criterion schema.",
      );
    const retired = stored.object.retiredAt !== null;
    return {
      ...target,
      revision: criterionContractRevision(stored),
      state: retired ? "retired" : "current",
      source: { path: stored.path, checksum: stored.checksum },
      reasons: retired
        ? [
            {
              code: "RETIRED_CRITERION",
              message: "This criterion is retired and no longer provides current support.",
              criterion: target,
            },
          ]
        : [],
    };
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FrameworkError && error.code === "NOT_FOUND")
      return unknown(
        "MISSING_CRITERION",
        "The referenced criterion is absent from the inspected sources.",
      );
    if (error instanceof FrameworkError && error.code === "DUPLICATE_ID")
      return unknown(
        "AMBIGUOUS_CRITERION",
        "More than one source record claims the criterion identity.",
      );
    return unknown("UNREADABLE_CRITERION", "The criterion cannot be safely read.");
  }
}

export async function guardVerificationCriteria(
  facade: ObjectFacade,
  item: WorkItem,
  observation: VerificationObservation,
  signal?: AbortSignal,
): Promise<void> {
  appendVerificationObservation(item, observation);
  for (const criterion of observation.criteria) {
    if (criterion.type === "work_acceptance") continue;
    const current = await readCriterion(facade, criterion.id, signal);
    if (current.state !== "current" || current.revision !== criterion.revision)
      throw new FrameworkError(
        "CRITERION_REVISION_CONFLICT",
        "Canonical criterion evidence must match a readable current contract revision.",
        { criterion, current },
      );
  }
}

interface FreshnessAccumulator {
  stale: boolean;
  unknown: boolean;
  unstable: boolean;
  reasons: VerificationReason[];
}

function freshness(value: FreshnessAccumulator): VerificationFreshness {
  return value.unstable ? "unknown" : value.stale ? "stale" : value.unknown ? "unknown" : "current";
}

function compareFile(
  path: string,
  expected: string | undefined,
  file: VerificationFileState | undefined,
  artifact: boolean,
  result: FreshnessAccumulator,
): void {
  const label = artifact ? "Result artifact" : "Declared input";
  if (!expected) {
    result.unknown = true;
    result.reasons.push({
      code: "ARTIFACT_CHECKSUM_MISSING",
      message: "The result artifact lacks a content fingerprint.",
      path,
    });
    return;
  }
  if (file?.state !== "read") {
    if (!artifact && file?.state === "missing") result.stale = true;
    else result.unknown = true;
    if (file?.state === "changed") result.unstable = true;
    result.reasons.push({
      code: `${artifact ? "ARTIFACT" : "INPUT"}_${(file?.state ?? "omitted").toUpperCase()}`,
      message: `${label} content could not be established as stable current bytes.`,
      path,
    });
    return;
  }
  if (file.checksum !== expected) {
    if (artifact) result.unknown = true;
    else result.stale = true;
    result.reasons.push({
      code: artifact ? "ARTIFACT_CHANGED" : "INPUT_CHANGED",
      message: `${label} bytes differ from the recorded fingerprint.`,
      path,
    });
  }
}

/** The policy compares declared content, never timestamps or a commit name alone. */
export function evaluateVerificationObservation(
  observation: VerificationObservation,
  context: VerificationEvaluationContext,
): VerificationObservationAssessment {
  const shared: FreshnessAccumulator = {
    stale: false,
    unknown: false,
    unstable: false,
    reasons: [],
  };
  const unknown = (code: string, message: string) => {
    shared.unknown = true;
    shared.reasons.push({ code, message });
  };
  if (observation.kind !== "observed")
    unknown(
      "AUTHORED_ASSERTION",
      "An authored assertion is distinct from a declared observation of execution.",
    );
  if (observation.state === "not-run")
    unknown("NOT_RUN", "The observation explicitly records no execution.");
  if (!observation.provenance.command && !observation.provenance.probe)
    unknown(
      "EXECUTION_PROVENANCE_MISSING",
      "No command or inspection probe identifies the observed check.",
    );
  if (!observation.provenance.inputsComplete || observation.provenance.inputs.length === 0)
    unknown(
      "INCOMPLETE_INPUT_PROVENANCE",
      "The declared input scope is incomplete or has no content fingerprints; commit and working-tree labels are insufficient.",
    );
  if (observation.artifacts.length === 0)
    unknown("RESULT_ARTIFACT_MISSING", "No inspectable result artifact is recorded.");
  for (const input of observation.provenance.inputs)
    compareFile(input.path, input.checksum, context.files.get(input.path), false, shared);
  for (const artifact of observation.artifacts)
    compareFile(artifact.path, artifact.checksum, context.files.get(artifact.path), true, shared);
  const current = new Map(
    context.criteria.map((criterion) => [criterionKey(criterion), criterion]),
  );
  const criteria = observation.criteria.map((criterion): ObservationCriterionAssessment => {
    const result: FreshnessAccumulator = { ...shared, reasons: [...shared.reasons] };
    const inspected = current.get(criterionKey(criterion));
    if (!inspected) {
      result.stale = true;
      result.reasons.push({
        code: "CRITERION_NOT_IN_CONTRACT",
        message: "The observation's criterion is no longer in this work item's declared contract.",
        criterion,
      });
    } else if (inspected.state === "unknown") {
      result.unknown = true;
      result.reasons.push(...inspected.reasons);
    } else if (inspected.state === "retired" || inspected.revision !== criterion.revision) {
      result.stale = true;
      result.reasons.push(...inspected.reasons, {
        code: "CRITERION_CHANGED",
        message: "The criterion contract revision differs from the observed revision.",
        criterion,
      });
    }
    return { ...criterion, freshness: freshness(result), reasons: result.reasons };
  });
  const state = criteria.some((criterion) => criterion.freshness === "stale")
    ? "stale"
    : criteria.some((criterion) => criterion.freshness === "unknown")
      ? "unknown"
      : freshness(shared);
  return {
    id: observation.id,
    kind: observation.kind,
    state: observation.state,
    recordedAt: observation.recordedAt,
    freshness: shared.unstable ? "unknown" : state,
    reasons: shared.reasons,
    criteria,
  };
}

export interface VerificationAssessmentOptions {
  readonly projectRoot?: string;
  readonly observationLimit?: number;
  readonly maxFiles?: number;
}

async function inspectFiles(
  observations: readonly VerificationObservation[],
  options: VerificationAssessmentOptions,
  signal?: AbortSignal,
): Promise<Map<string, VerificationFileState>> {
  const paths = [
    ...new Set(
      observations.flatMap((observation) => [
        ...observation.provenance.inputs.map((input) => input.path),
        ...observation.artifacts.map((artifact) => artifact.path),
      ]),
    ),
  ];
  const states = new Map<string, VerificationFileState>();
  const maximum = options.maxFiles ?? 200;
  const selected = paths.slice(0, maximum);
  for (const omitted of paths.slice(maximum)) states.set(omitted, { state: "omitted" });
  if (options.projectRoot === undefined) {
    for (const file of selected) states.set(file, { state: "unconfigured" });
    return states;
  }
  const files = new ConfinedFilesystem(options.projectRoot, {
    ...storageFilesystemOptions(options.projectRoot),
    readOnly: true,
    maxFileBytes: 5_000_000,
  });
  try {
    try {
      await files.initialize();
    } catch {
      signal?.throwIfAborted();
      for (const file of selected) states.set(file, { state: "unreadable" });
      return states;
    }
    for (const file of selected) {
      signal?.throwIfAborted();
      try {
        const checksum = await files.hash(file, signal);
        states.set(file, checksum === null ? { state: "missing" } : { state: "read", checksum });
      } catch {
        signal?.throwIfAborted();
        states.set(file, { state: "unreadable" });
      }
    }
    // A second bounded read catches edits during assembly without promising a filesystem snapshot.
    for (const file of selected) {
      const previous = states.get(file);
      if (previous?.state !== "read") continue;
      try {
        if ((await files.hash(file, signal)) !== previous.checksum)
          states.set(file, { state: "changed" });
      } catch {
        signal?.throwIfAborted();
        states.set(file, { state: "changed" });
      }
    }
    return states;
  } finally {
    await files.close();
  }
}

export async function assessVerification(
  facade: ObjectFacade,
  id: string,
  options: VerificationAssessmentOptions = {},
  signal?: AbortSignal,
) {
  const limit = options.observationLimit ?? 100;
  const maxFiles = options.maxFiles ?? 200;
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isSafeInteger(maxFiles) ||
    maxFiles < 1 ||
    maxFiles > 1000
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Observation limits are 1..200 and file limits are 1..1000.",
    );
  const stored = completeWorkItem(await facade.get("work_item", id.toLowerCase(), signal));
  const item = stored.object;
  const currentCriteria: CurrentCriterion[] = (item.acceptanceItems ?? []).map((criterion) => ({
    type: "work_acceptance",
    id: criterion.id,
    revision: criterion.revision,
    state: "current",
    reasons: [],
  }));
  const criterionIds = [
    ...new Set(
      (item.intentRefs ?? [])
        .filter(
          (reference) =>
            ["implements", "verifies"].includes(reference.role) &&
            reference.target.type === "scenario_acceptance_criteria",
        )
        .map((reference) => reference.target.id.toLowerCase()),
    ),
  ];
  for (const criterionId of criterionIds)
    currentCriteria.push(await readCriterion(facade, criterionId, signal));
  const all = item.verificationObservations ?? [];
  const observed = all.slice(-limit);
  const files = await inspectFiles(observed, { ...options, maxFiles }, signal);
  const assessments = observed.map((observation) =>
    evaluateVerificationObservation(observation, { criteria: currentCriteria, files }),
  );
  const diagnostics: VerificationReason[] = [];
  if (item.acceptance.length > 0 && item.acceptanceItems === undefined)
    diagnostics.push({
      code: "LEGACY_ACCEPTANCE_UNIDENTIFIED",
      message:
        "Legacy acceptance text remains readable; convert it explicitly before claiming criterion-level coverage.",
    });
  if (currentCriteria.length === 0)
    diagnostics.push({
      code: "NO_IDENTIFIED_CRITERIA",
      message:
        "No stable acceptance conditions or implementing/verifying criterion references are declared.",
    });
  let changed = false;
  for (const criterion of currentCriteria) {
    if (criterion.type !== "scenario_acceptance_criteria" || criterion.source === undefined)
      continue;
    try {
      const current = await facade.get(criterion.type, criterion.id, signal);
      if (current.partial || current.assurance || current.checksum !== criterion.source.checksum)
        changed = true;
    } catch {
      signal?.throwIfAborted();
      changed = true;
    }
  }
  try {
    const latest: ReadObject = await facade.get("work_item", item.id, signal);
    if (latest.partial || latest.assurance || latest.checksum !== stored.checksum) changed = true;
  } catch {
    signal?.throwIfAborted();
    changed = true;
  }
  if (changed)
    diagnostics.push({
      code: "SOURCE_CHANGED_DURING_ASSESSMENT",
      message:
        "A contract source changed while evidence was assembled; inspect again before relying on its freshness.",
    });
  const criteria = currentCriteria.map((criterion) => {
    const latest = [...assessments]
      .reverse()
      .find((assessment) =>
        assessment.criteria.some((scope) => criterionKey(scope) === criterionKey(criterion)),
      );
    const scope = latest?.criteria.find(
      (candidate) => criterionKey(candidate) === criterionKey(criterion),
    );
    const reasons = [...(scope?.reasons ?? criterion.reasons)];
    if (!scope)
      reasons.push({
        code: all.length > observed.length ? "OBSERVATION_NOT_IN_WINDOW" : "NO_OBSERVATION",
        message: "No observation for this criterion is in the inspected history window.",
        criterion,
      });
    if (latest?.state === "failed")
      reasons.push({
        code: "CHECK_FAILED",
        message: "The latest recorded check for this criterion failed.",
        criterion,
      });
    if (changed)
      reasons.push(
        ...diagnostics.filter((reason) => reason.code === "SOURCE_CHANGED_DURING_ASSESSMENT"),
      );
    const state = latest?.state ?? "missing";
    const criterionFreshness: VerificationFreshness = changed
      ? "unknown"
      : (scope?.freshness ?? "unknown");
    return {
      type: criterion.type,
      id: criterion.id,
      revision: criterion.revision,
      freshness: criterionFreshness,
      state,
      ...(latest === undefined ? {} : { observationId: latest.id }),
      ...(criterion.source === undefined ? {} : { source: criterion.source }),
      reasons,
    };
  });
  const supported =
    criteria.length > 0 &&
    diagnostics.length === 0 &&
    criteria.every(
      (criterion) => criterion.state === "passed" && criterion.freshness === "current",
    );
  return {
    id: item.id,
    path: stored.path,
    checksum: stored.checksum,
    policy: "declared-content-sha256-v1",
    criteria,
    observations: changed
      ? assessments.map((assessment) => ({
          ...assessment,
          freshness: "unknown" as const,
          reasons: [
            ...assessment.reasons,
            ...diagnostics.filter((reason) => reason.code === "SOURCE_CHANGED_DURING_ASSESSMENT"),
          ],
          criteria: assessment.criteria.map((criterion) => ({
            ...criterion,
            freshness: "unknown" as const,
            reasons: [
              ...criterion.reasons,
              ...diagnostics.filter((reason) => reason.code === "SOURCE_CHANGED_DURING_ASSESSMENT"),
            ],
          })),
        }))
      : assessments,
    diagnostics,
    currentPassingSupport: supported,
    acceptanceEstablished: false as const,
    executionIndependentlyVerified: false as const,
    history: {
      total: all.length,
      inspected: observed.length,
      omitted: all.length - observed.length,
      offset: all.length - observed.length,
      fullSource: stored.path,
    },
    fileScope: {
      total: files.size,
      read: [...files.values()].filter((file) => file.state === "read").length,
      maximum: maxFiles,
    },
    consistency: changed ? "changed-during-read" : "independent-reads",
    limitations: [
      "Freshness covers the explicitly declared criterion and input scope; it does not prove that the scope is complete.",
      "Observed execution is an authored provenance declaration, not a check executed or independently witnessed by Structree.",
      "The latest appended observation for each criterion is authoritative for this report; earlier results remain in source history.",
      "Content reads are bounded and rechecked; no cross-file transactional snapshot is promised.",
    ],
  };
}

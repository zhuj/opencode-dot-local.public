import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject } from "../../lib/types.ts";
import { ObjectFieldTimestampSchema } from "../../object-fields/schemas.ts";
import { isMemoryDefinition } from "../memory/registry.ts";
import { memoryRecall } from "../memory/workflows-read.ts";
import {
  type PlanningMilestone,
  PlanningMilestoneSchema,
  type PlanningSyncPoint,
  PlanningSyncPointSchema,
  progressText,
  type WorkItem,
  WorkItemIDSchema,
  WorkItemSchema,
} from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { PRRSchema } from "../structree/schemas/prr.ts";
import { intentTargetKey, isModeledIntentTarget, type WorkIntentReference } from "./contracts.ts";
import { inspectIntentReference } from "./traceability.ts";
import { assessVerification } from "./verification.ts";
import { inheritWorkflowProfile } from "./workflow-profiles.ts";

export const CONTEXT_BUDGET_MIN = 1024;
export const CONTEXT_BUDGET_DEFAULT = 16384;
export const CONTEXT_BUDGET_MAX = 1048576;
const SOURCE_RECHECK_LIMIT = 128;
const INTENT_READ_LIMIT = 24;
const DEPENDENCY_READ_LIMIT = 24;

type ProgressDependencyRecord = WorkItem | PlanningMilestone | PlanningSyncPoint;
const dependencySchemas = {
  work_item: WorkItemSchema,
  planning_milestone: PlanningMilestoneSchema,
  planning_sync_point: PlanningSyncPointSchema,
} as const;

export const BoundedContextRequestSchema = Schema.Struct({
  id: WorkItemIDSchema,
  query: Schema.optionalKey(progressText(2000)),
  maxBytes: Schema.optionalKey(Schema.Int),
  observedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
});
export type BoundedContextRequest = typeof BoundedContextRequestSchema.Type;
export const BoundedContextOutputSchema = Schema.Struct({
  version: Schema.Literal(1),
  observedAt: ObjectFieldTimestampSchema,
  work: Schema.JsonObject,
  knowledgeStatus: Schema.Literals(["not-requested", "recalled", "unavailable"]),
  consistency: Schema.JsonObject,
  budget: Schema.JsonObject,
  omissions: Schema.Record(Schema.String, Schema.Number),
  sections: Schema.Array(Schema.JsonObject),
  diagnostics: Schema.Array(Schema.JsonObject),
  continuation: Schema.JsonObject,
});
export interface ContextOptions {
  /** Supplied by the trusted host; requests cannot select a different filesystem root. */
  readonly projectRoot?: string;
  /** Input-repair metadata supplied by the existing session tool is included in the measured result. */
  readonly meta?: CallToolResult["_meta"];
}

interface SourceRevision {
  readonly type: string;
  readonly id: string;
  readonly path: string;
  readonly checksum: string;
}
interface Candidate {
  readonly group: string;
  readonly value: Record<string, unknown>;
  readonly workField?: string;
}

export function contextResultBytes(result: CallToolResult): number {
  return Buffer.byteLength(JSON.stringify(result), "utf8");
}

function sourceRevision(stored: ReadObject): SourceRevision {
  return {
    type: stored.type,
    id: stored.object.id,
    path: stored.path,
    checksum: stored.checksum,
  };
}

function sourceKey(source: Pick<SourceRevision, "type" | "id">): string {
  return JSON.stringify([source.type, source.id]);
}

function contextError(code: string, message: string): CallToolResult {
  return { content: [], structuredContent: { error: { code, message } }, isError: true };
}

function bodySections(body: string): readonly string[] {
  // A section stays whole so a truncated sentence cannot lose its condition or negation.
  return body.split(/(?=^#{1,6} )/mu).filter((section) => section.trim().length > 0);
}

/**
 * The budget covers this complete MCP CallToolResult, including its empty content array.
 * No duplicated text payload or repair metadata is appended after measurement.
 */
export async function boundedSessionContext(
  facade: ObjectFacade,
  request: BoundedContextRequest,
  options: ContextOptions = {},
  signal?: AbortSignal,
): Promise<CallToolResult> {
  let input: BoundedContextRequest;
  try {
    input = Schema.decodeUnknownSync(BoundedContextRequestSchema, { onExcessProperty: "error" })(
      request,
    );
  } catch {
    return contextError("VALIDATION_ERROR", "Invalid bounded context request.");
  }
  const maxBytes = input.maxBytes ?? CONTEXT_BUDGET_DEFAULT;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < CONTEXT_BUDGET_MIN)
    return contextError(
      "CONTEXT_BUDGET_TOO_SMALL",
      `The minimum supported budget is ${CONTEXT_BUDGET_MIN} UTF-8 bytes.`,
    );
  if (maxBytes > CONTEXT_BUDGET_MAX)
    return contextError(
      "CONTEXT_BUDGET_TOO_LARGE",
      `The maximum supported budget is ${CONTEXT_BUDGET_MAX} UTF-8 bytes.`,
    );
  signal?.throwIfAborted();
  const observedAt = input.observedAt ?? new Date().toISOString();
  const revisions = new Map<string, SourceRevision>();
  const changing = new Set<string>();
  const uncertain = new Set<string>();
  const modeled = new Map<
    string,
    { reference: WorkIntentReference; checksum: string | undefined }
  >();
  const remember = (source: SourceRevision, incomplete = false) => {
    const key = sourceKey(source);
    const previous = revisions.get(key);
    if (previous && previous.checksum !== source.checksum) changing.add(key);
    if (!previous) revisions.set(key, source);
    if (incomplete) uncertain.add(key);
  };
  const tracked = new Proxy(facade, {
    get(target, key) {
      if (key === "get")
        return async (type: string, id: string, inner?: AbortSignal) => {
          const stored = await target.get(type, id, inner);
          remember(
            sourceRevision(stored),
            stored.partial === true || stored.assurance !== undefined,
          );
          return stored;
        };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  inheritWorkflowProfile(facade, tracked);
  const diagnostics: Record<string, unknown>[] = [];
  let stored: ReturnType<typeof completeWorkItem>;
  try {
    stored = completeWorkItem(await tracked.get("work_item", input.id.toLowerCase(), signal));
  } catch (error) {
    signal?.throwIfAborted();
    return contextError(
      error instanceof FrameworkError ? error.code : "CONTEXT_SOURCE_UNAVAILABLE",
      "The owning work source could not be read with verified identity.",
    );
  }
  const item = stored.object;
  const candidates: Candidate[] = [
    { group: "nextAction", workField: "nextAction", value: { text: item.nextAction } },
    ...item.blockers.map((text) => ({ group: "blockers", value: { kind: "blocker", text } })),
    { group: "title", workField: "title", value: { text: item.title } },
    { group: "outcome", workField: "outcome", value: { text: item.outcome } },
  ];
  if (item.owner)
    candidates.push({ group: "owner", workField: "owner", value: { text: item.owner } });
  if (item.display)
    candidates.push({ group: "display", value: { kind: "display", display: item.display } });

  for (const [index, text] of item.acceptance.entries()) {
    const identified = item.acceptanceItems?.[index];
    candidates.push({
      group: "acceptance",
      value: {
        kind: "acceptance",
        text,
        ...(identified
          ? { id: identified.id, revision: identified.revision }
          : { legacyIndex: index }),
      },
    });
  }
  try {
    const verification = await assessVerification(
      tracked,
      item.id,
      { ...options, observationLimit: 50, maxFiles: 100 },
      signal,
    );
    candidates.push({
      group: "verification",
      value: {
        kind: "verification",
        currentPassingSupport: verification.currentPassingSupport,
        acceptanceEstablished: false,
        policy: verification.policy,
        history: verification.history,
      },
    });
    for (const criterion of verification.criteria)
      candidates.push({
        group: "criterionEvidence",
        value: { kind: "criterion-evidence", ...criterion },
      });
    diagnostics.push(...verification.diagnostics.map((reason) => ({ ...reason })));
  } catch (error) {
    signal?.throwIfAborted();
    diagnostics.push({
      code: error instanceof FrameworkError ? error.code : "VERIFICATION_UNAVAILABLE",
      message: "Verification freshness could not be assessed; no current support is inferred.",
    });
  }

  const refs = item.intentRefs ?? [];
  for (const reference of refs.slice(0, INTENT_READ_LIMIT)) {
    const inspected = await inspectIntentReference(tracked, reference, signal);
    if (isModeledIntentTarget(reference.target.type))
      modeled.set(`modeled:${intentTargetKey(reference.target)}`, {
        reference,
        checksum: inspected.source?.checksum,
      });
    candidates.push({
      group: "intent",
      value: { kind: reference.target.type === "adr" ? "decision" : "intent", ...inspected },
    });
    if (
      !isModeledIntentTarget(reference.target.type) &&
      (inspected.state === "resolved" ||
        inspected.state === "changed" ||
        inspected.state === "retired")
    ) {
      try {
        const target = await tracked.get(reference.target.type, reference.target.id, signal);
        if (
          target.type === "prr" &&
          !target.partial &&
          !target.assurance &&
          Schema.is(PRRSchema)(target.object)
        )
          candidates.push({
            group: "requirements",
            value: {
              kind: "requirements",
              referenceId: reference.id,
              project: target.object.relations.project,
              requirements: target.object.requirements,
              source: sourceRevision(target),
              semantics:
                "Requirements agreement is authored provenance, not implementation progress or executed verification.",
            },
          });
        const body = bodySections(target.body);
        for (const [index, text] of body.slice(0, 8).entries())
          candidates.push({
            group: "intentBody",
            value: {
              kind: "intent-body",
              referenceId: reference.id,
              index,
              text,
              source: sourceRevision(target),
            },
          });
        if (body.length > 8)
          diagnostics.push({
            code: "INTENT_BODY_LIMIT",
            referenceId: reference.id,
            omitted: body.length - 8,
          });
      } catch {
        signal?.throwIfAborted();
        diagnostics.push({ code: "INTENT_BODY_UNAVAILABLE", referenceId: reference.id });
      }
    }
  }
  if (refs.length > INTENT_READ_LIMIT)
    diagnostics.push({ code: "INTENT_READ_LIMIT", omitted: refs.length - INTENT_READ_LIMIT });

  // Dependencies are typed envelopes ({targetType, targetId}); resolve each by
  // its own type so a milestone/syncpoint target renders as itself, never as a
  // same-id work item. Bare-string legacy entries default to work_item.
  const rawDependencies: readonly unknown[] = item.relations.dependencies;
  const dependencyRefs = rawDependencies.slice(0, DEPENDENCY_READ_LIMIT).map((entry) => {
    if (typeof entry === "string") return { targetType: "work_item", targetId: entry };
    if (entry !== null && typeof entry === "object" && !Array.isArray(entry)) {
      const { targetType, targetId } = entry as Record<string, unknown>;
      if (typeof targetType === "string" && targetType.length > 0 && typeof targetId === "string")
        return { targetType, targetId };
    }
    return undefined;
  });
  for (const ref of dependencyRefs) {
    if (ref === undefined) {
      diagnostics.push({ code: "DEPENDENCY_UNAVAILABLE", reason: "MALFORMED_DEPENDENCY" });
      continue;
    }
    const { targetType, targetId: id } = ref;
    try {
      if (!Object.hasOwn(dependencySchemas, targetType))
        throw new FrameworkError(
          "UNSUPPORTED_TARGET_TYPE",
          `Dependency target type ${targetType} is not supported in session context.`,
        );
      const storedDependency = await tracked.get(targetType, id, signal);
      let record: ProgressDependencyRecord;
      if (targetType === "work_item") {
        record = completeWorkItem(storedDependency).object;
      } else {
        const schemaOk =
          targetType === "planning_milestone"
            ? Schema.is(PlanningMilestoneSchema)(storedDependency.object)
            : Schema.is(PlanningSyncPointSchema)(storedDependency.object);
        if (
          storedDependency.partial ||
          storedDependency.assurance ||
          storedDependency.type !== targetType ||
          !schemaOk
        )
          throw new FrameworkError(
            "VALIDATION_ERROR",
            `Dependency source is not a complete schema-valid ${targetType}.`,
          );
        record = storedDependency.object as ProgressDependencyRecord;
      }
      candidates.push({
        group: "dependencies",
        value: {
          kind: "dependency",
          targetType,
          source: sourceRevision(storedDependency),
          title: record.title,
          status: record.status,
          blockers: record.blockers,
          nextAction: record.nextAction,
          readiness: "not-assessed",
        },
      });
    } catch (error) {
      signal?.throwIfAborted();
      diagnostics.push({
        code: "DEPENDENCY_UNAVAILABLE",
        id,
        targetType,
        reason: error instanceof FrameworkError ? error.code : "READ_FAILED",
      });
    }
  }
  if (item.relations.dependencies.length > DEPENDENCY_READ_LIMIT)
    diagnostics.push({
      code: "DEPENDENCY_READ_LIMIT",
      omitted: item.relations.dependencies.length - DEPENDENCY_READ_LIMIT,
    });

  let knowledgeStatus: "not-requested" | "recalled" | "unavailable" = "not-requested";
  let memoryContinuation: { offset: number } | null = null;
  let unreturnedMemories = 0;
  if (input.query !== undefined) {
    if (!facade.definitions.some(isMemoryDefinition)) {
      knowledgeStatus = "unavailable";
      diagnostics.push({
        code: "MEMORY_UNAVAILABLE",
        message: "The memory domain is not installed.",
      });
    } else {
      try {
        const knowledge = await memoryRecall(
          tracked,
          {
            query: input.query,
            maxScan: 100,
            limit: 5,
            maxChars: Math.max(1000, Math.min(maxBytes, 12000)),
          },
          signal,
        );
        knowledgeStatus = "recalled";
        memoryContinuation = knowledge.source.continuation;
        unreturnedMemories = knowledge.matchingScanned - knowledge.memories.length;
        for (const memory of knowledge.memories) {
          remember({ type: "memory", id: memory.id, path: memory.path, checksum: memory.checksum });
          candidates.push({ group: "memories", value: { kind: "memory", ...memory } });
        }
        candidates.push({
          group: "memoryCoverage",
          value: {
            kind: "memory-coverage",
            source: knowledge.source,
            exhaustive: knowledge.exhaustive,
            matchingScanned: knowledge.matchingScanned,
            resultsTruncated: knowledge.resultsTruncated,
          },
        });
        diagnostics.push(...knowledge.diagnostics);
      } catch (error) {
        signal?.throwIfAborted();
        knowledgeStatus = "unavailable";
        diagnostics.push({
          code: error instanceof FrameworkError ? error.code : "MEMORY_UNAVAILABLE",
          message: "Memory recall failed; unavailable results do not establish absence.",
        });
      }
    }
  }

  for (const checkpoint of item.checkpoints.slice(-5).reverse())
    candidates.push({ group: "checkpoints", value: { kind: "checkpoint", ...checkpoint } });
  const sections = bodySections(stored.body);
  for (const [index, text] of sections.slice(0, 32).entries())
    candidates.push({ group: "body", value: { kind: "work-body", index, text } });

  let checked = 0;
  for (const source of [...revisions.values()].slice(0, SOURCE_RECHECK_LIMIT)) {
    signal?.throwIfAborted();
    checked++;
    const key = sourceKey(source);
    try {
      const current = await facade.get(source.type, source.id, signal);
      if (current.partial || current.assurance) uncertain.add(key);
      if (current.checksum !== source.checksum) changing.add(key);
    } catch {
      signal?.throwIfAborted();
      uncertain.add(key);
    }
  }
  for (const [key, observation] of modeled) {
    if (checked >= SOURCE_RECHECK_LIMIT) break;
    signal?.throwIfAborted();
    checked++;
    const current = await inspectIntentReference(tracked, observation.reference, signal);
    if (
      !current.source ||
      ["unavailable", "missing", "partial", "ambiguous"].includes(current.state)
    )
      uncertain.add(key);
    else if (current.source.checksum !== observation.checksum) changing.add(key);
  }
  for (const key of changing)
    diagnostics.push({
      code: "SOURCE_CHANGED_DURING_CONTEXT",
      source: revisions.get(key) ?? modeled.get(key)?.reference.target,
    });
  for (const key of uncertain)
    diagnostics.push({
      code: "SOURCE_UNVERIFIED_DURING_CONTEXT",
      source: revisions.get(key) ?? modeled.get(key)?.reference.target,
    });
  const unchecked = Math.max(0, revisions.size + modeled.size - checked);
  const omissions: Record<string, number> = {
    bodyReadLimit: Math.max(0, sections.length - 32),
    intentReadLimit: Math.max(0, refs.length - INTENT_READ_LIMIT),
    dependencyReadLimit: Math.max(0, item.relations.dependencies.length - DEPENDENCY_READ_LIMIT),
    unreturnedMemories,
  };
  for (const candidate of candidates)
    omissions[candidate.group] = (omissions[candidate.group] ?? 0) + 1;
  omissions.diagnostics = diagnostics.length;
  const work: Record<string, unknown> = {
    id: item.id,
    status: item.status,
    path: stored.path,
    checksum: stored.checksum,
    blockerCount: item.blockers.length,
  };
  const selected: Record<string, unknown>[] = [];
  const selectedDiagnostics: Record<string, unknown>[] = [];
  const budget = { maxBytes, usedBytes: 0, unit: "UTF-8 bytes", boundary: "CallToolResult" };
  const bundle: Record<string, unknown> = {
    version: 1,
    observedAt,
    work,
    knowledgeStatus,
    consistency: {
      state:
        changing.size > 0
          ? "changed"
          : uncertain.size > 0 || unchecked > 0
            ? "unverified"
            : "rechecked",
      checked,
      changed: changing.size,
      uncertain: uncertain.size,
      unchecked,
      snapshot: false,
    },
    budget,
    omissions,
    sections: selected,
    diagnostics: selectedDiagnostics,
    continuation: { work: "work_item_get", memory: memoryContinuation },
  };
  const result: CallToolResult = {
    content: [],
    structuredContent: bundle,
    ...(options.meta === undefined ? {} : { _meta: options.meta }),
  };
  const measure = () => {
    for (let iteration = 0; iteration < 8; iteration++) {
      const bytes = contextResultBytes(result);
      if (budget.usedBytes === bytes) return bytes;
      budget.usedBytes = bytes;
    }
    return contextResultBytes(result);
  };
  if (measure() > maxBytes)
    return contextError(
      "CONTEXT_IDENTITY_EXCEEDS_BUDGET",
      options.meta === undefined
        ? "The requested budget cannot retain source identity and omission metadata; request a larger budget."
        : "Input-repair metadata and source identity do not fit this budget; repair details are omitted. Use a canonical request or a larger budget.",
    );
  const include = (candidate: Candidate) => {
    if (candidate.workField) work[candidate.workField] = candidate.value.text;
    else selected.push(candidate.value);
    omissions[candidate.group] = (omissions[candidate.group] ?? 0) - 1;
    if (measure() > maxBytes) {
      if (candidate.workField) delete work[candidate.workField];
      else selected.pop();
      omissions[candidate.group] = (omissions[candidate.group] ?? 0) + 1;
    }
  };
  for (const candidate of candidates.filter((candidate) =>
    ["nextAction", "blockers"].includes(candidate.group),
  ))
    include(candidate);
  // Uncertainty precedes optional prose; omission counts remain even when its detail cannot fit.
  for (const diagnostic of diagnostics) {
    selectedDiagnostics.push(diagnostic);
    omissions.diagnostics = (omissions.diagnostics ?? 0) - 1;
    if (measure() > maxBytes) {
      selectedDiagnostics.pop();
      omissions.diagnostics = (omissions.diagnostics ?? 0) + 1;
    }
  }
  const priority = [
    "title",
    "outcome",
    "owner",
    "display",
    "verification",
    "acceptance",
    "criterionEvidence",
    "dependencies",
    "intent",
    "requirements",
    "memoryCoverage",
    "memories",
    "checkpoints",
    "intentBody",
    "body",
  ];
  for (const candidate of candidates
    .filter((candidate) => !["nextAction", "blockers"].includes(candidate.group))
    .sort((left, right) => priority.indexOf(left.group) - priority.indexOf(right.group)))
    include(candidate);
  measure();
  return result;
}

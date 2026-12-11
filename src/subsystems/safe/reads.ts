import { Schema } from "effect";
import { isValidInputId } from "../../lib/base-schema.ts";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { blockingWorkItemDependencyIds } from "../progress/dependencies.ts";
import {
  compareSafeIds,
  loadSafeInventory,
  type PlanningSource,
  SAFE_ISSUE_MAX,
  SAFE_PAGE_MAX,
  SAFE_SCAN_MAX,
  type SafeInventory,
  type SafeSource,
  type SourceType,
  safeKey,
} from "./inventory.ts";
import { isSafeAvailable } from "./registry.ts";
import { SafeInputIdSchema, SafeWsjfCohortSchema } from "./schemas.ts";
import {
  assignmentTarget,
  inspectSafeRelations,
  planningReferences,
  SAFE_RELATION_CHECK_MAX,
  type SafeFinding,
  type SafeScope,
  safeScopes,
} from "./validation.ts";

const SAFE_PAGE_DEFAULT = 50;
const SAFE_REFERENCE_PREVIEW = 12;
const pageFields = {
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: SAFE_PAGE_MAX })),
  ),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  maxScan: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: SAFE_SCAN_MAX })),
  ),
};
export const SafeContextRequestSchema = Schema.Struct({
  projectId: SafeInputIdSchema,
  ...pageFields,
});
export const SafePiBoardRequestSchema = Schema.Struct({ piId: SafeInputIdSchema, ...pageFields });
export const SafeOutcomeHistoryRequestSchema = Schema.Struct({
  objectiveId: SafeInputIdSchema,
  ...pageFields,
});
export const SafeWsjfRequestSchema = Schema.Struct({
  piId: SafeInputIdSchema,
  cohort: SafeWsjfCohortSchema,
  ...pageFields,
});
export const SafeValidateRequestSchema = Schema.Struct({
  projectId: Schema.optionalKey(SafeInputIdSchema),
  piId: Schema.optionalKey(SafeInputIdSchema),
  ...pageFields,
}).check(
  Schema.makeFilter((request) => request.projectId === undefined || request.piId === undefined, {
    message: "Choose at most one project or PI.",
  }),
);

export type SafeContextRequest = typeof SafeContextRequestSchema.Type;
export type SafePiBoardRequest = typeof SafePiBoardRequestSchema.Type;
export type SafeOutcomeHistoryRequest = typeof SafeOutcomeHistoryRequestSchema.Type;
export type SafeWsjfRequest = typeof SafeWsjfRequestSchema.Type;
export type SafeValidateRequest = typeof SafeValidateRequestSchema.Type;
type PageRequest = Pick<SafeValidateRequest, "limit" | "offset" | "maxScan">;

function canonicalId(id: string): string {
  if (!isValidInputId(id))
    throw new FrameworkError("VALIDATION_ERROR", "Invalid SAFe reference identifier.");
  return id.toLowerCase();
}

async function observation(facade: ObjectFacade, request: PageRequest, signal?: AbortSignal) {
  const limit = request.limit ?? SAFE_PAGE_DEFAULT;
  const offset = request.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > SAFE_PAGE_MAX)
    throw new FrameworkError("VALIDATION_ERROR", `SAFe limit must be 1..${SAFE_PAGE_MAX}.`);
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw new FrameworkError("VALIDATION_ERROR", "SAFe offset must be a nonnegative safe integer.");
  const inventory = await loadSafeInventory(facade, request.maxScan, signal);
  const scopes = safeScopes(inventory);
  const validation = inspectSafeRelations(inventory, scopes, signal);
  return {
    inventory,
    scopes,
    validation,
    page<T>(records: readonly T[]) {
      return {
        values: records.slice(offset, offset + limit),
        page: {
          offset,
          limit,
          observedCount: records.length,
          hasMore: offset + limit < records.length,
        },
      };
    },
  };
}
type Observation = Awaited<ReturnType<typeof observation>>;

function sourceSummary<T extends SourceType>(source: SafeSource<T>) {
  return {
    type: source.type,
    id: source.id,
    title: source.object.title.slice(0, 200),
    retiredAt: source.object.retiredAt?.toISOString() ?? null,
    path: source.path.slice(0, 1024),
    checksum: source.checksum.slice(0, 128),
  };
}

function selection<T extends SourceType>(inventory: SafeInventory, type: T, id: string) {
  const source = inventory.get(type, id);
  return source
    ? { state: "observed" as const, ...sourceSummary(source) }
    : { type, id, state: inventory.unresolved(type, id) };
}

function workSummary(inventory: SafeInventory, target: ReturnType<typeof assignmentTarget>) {
  const selected = selection(inventory, target.type, target.id);
  if (target.type === "feature") return selected;
  const work = inventory.get("work_item", target.id)?.object;
  if (!work) return selected;
  const task = work.task;
  return {
    ...selected,
    status: work.status,
    kind: task?.kind ?? null,
    queueId: task?.queueId ?? null,
    dependsOn: blockingWorkItemDependencyIds(work.relations.dependencies).slice(
      0,
      SAFE_REFERENCE_PREVIEW,
    ),
    dependsOnCount: blockingWorkItemDependencyIds(work.relations.dependencies).length,
    requiresToFinish: task?.requiresToFinish.slice(0, SAFE_REFERENCE_PREVIEW) ?? [],
    requiresToFinishCount: task?.requiresToFinish.length ?? 0,
  };
}

function scopeSummary(scope: SafeScope) {
  return {
    ...scope,
    projectIds: scope.projectIds.slice(0, SAFE_REFERENCE_PREVIEW),
    projectCount: scope.projectIds.length,
  };
}

function recordSummary(source: PlanningSource, view: Observation) {
  const refs = planningReferences(source);
  const scope = view.scopes.of(source);
  const key = safeKey(source.type, source.id);
  const base = {
    ...sourceSummary(source),
    scope: scopeSummary(scope),
    references: refs.slice(0, SAFE_REFERENCE_PREVIEW),
    referenceCount: refs.length,
    hasFindings: view.validation.invalid.has(key)
      ? true
      : view.validation.inspected.has(key)
        ? false
        : null,
  };
  switch (source.type) {
    case "safe_value_stream":
      return { ...base, kind: source.object.kind };
    case "safe_pi":
      return {
        ...base,
        startsOn: source.object.startsOn,
        endsOn: source.object.endsOn,
        mode: source.object.mode,
      };
    case "safe_iteration":
      return { ...base, startsOn: source.object.startsOn, endsOn: source.object.endsOn };
    case "safe_objective": {
      const { kind, commitment, plannedBusinessValue, actualBusinessValue, metric, assessment } =
        source.object;
      return {
        ...base,
        kind,
        commitment,
        plannedBusinessValue,
        actualBusinessValue,
        metric,
        level:
          scope.teamId !== undefined
            ? "team"
            : source.object.relations.portfolio !== undefined
              ? "portfolio"
              : "art",
        assessment: assessment && {
          ...assessment,
          note: assessment.note.slice(0, 400),
          noteTruncated: assessment.note.length > 400,
        },
        evidenceCount: source.object.evidences?.length ?? 0,
        reviewCount: source.object.reviews?.length ?? 0,
      };
    }
    case "safe_observation": {
      const { author, observedAt, measuredValue, target, evidences } = source.object;
      return {
        ...base,
        author,
        observedAt,
        measuredValue,
        target,
        evidenceCount: evidences.length,
      };
    }
    case "safe_risk":
      return {
        ...base,
        roam: source.object.roam,
        owner: source.object.owner,
        decision: source.object.decision?.slice(0, 400),
        mitigation: source.object.mitigation?.slice(0, 400),
        decisionTruncated: (source.object.decision?.length ?? 0) > 400,
        mitigationTruncated: (source.object.mitigation?.length ?? 0) > 400,
      };
    case "safe_assignment":
      return {
        ...base,
        estimate: source.object.estimate,
        wsjf: source.object.wsjf,
        work: workSummary(view.inventory, assignmentTarget(source.object)),
      };
    default:
      return base;
  }
}

function matchingFindings(view: Observation, applies: (source: PlanningSource) => boolean) {
  return view.validation.findings.filter(({ source }) => {
    const stored = view.inventory.get(source.type, source.id) as PlanningSource | undefined;
    return stored && applies(stored);
  });
}

function coverage(view: Observation, findings: readonly SafeFinding[], rootObserved = true) {
  const acquisitionComplete = view.inventory.complete;
  const validationComplete = view.validation.complete;
  return {
    complete: rootObserved && acquisitionComplete && validationComplete && findings.length === 0,
    observedAt: view.inventory.observedAt,
    consistency: "non-transactional" as const,
    scan: { ...view.inventory.scan, complete: acquisitionComplete },
    relationshipInspection: {
      checked: view.validation.checked,
      maximum: SAFE_RELATION_CHECK_MAX,
      complete: validationComplete,
    },
    sourceIssues: view.inventory.issues.slice(0, SAFE_ISSUE_MAX),
    omittedSourceIssues: Math.max(0, view.inventory.issues.length - SAFE_ISSUE_MAX),
    findingCount: findings.length,
  };
}

const findingPreview = (findings: readonly SafeFinding[]) => ({
  findings: findings.slice(0, SAFE_ISSUE_MAX),
  omittedFindings: Math.max(0, findings.length - SAFE_ISSUE_MAX),
});

const projectIncludes = (scope: SafeScope, id: string) => scope.projectIds.includes(id);
function piIncludes(scope: SafeScope, pi: SafeScope): boolean {
  if (scope.piId !== undefined) return scope.piId === pi.piId;
  if (scope.artId !== undefined) return scope.artId === pi.artId;
  if (scope.valueStreamId !== undefined) return scope.valueStreamId === pi.valueStreamId;
  return scope.portfolioId !== undefined && scope.portfolioId === pi.portfolioId;
}

export async function readSafeContext(
  facade: ObjectFacade,
  request: SafeContextRequest,
  signal?: AbortSignal,
) {
  const id = canonicalId(request.projectId);
  const view = await observation(facade, request, signal);
  const project = selection(view.inventory, "project", id);
  const include = (source: PlanningSource) => projectIncludes(view.scopes.of(source), id);
  const findings = matchingFindings(
    view,
    (source) => include(source) || view.scopes.of(source).projectIds.length === 0,
  );
  const { values, page } = view.page(view.inventory.planning.filter(include));
  return {
    project,
    ...coverage(view, findings, project.state === "observed"),
    ...findingPreview(findings),
    records: values.map((source) => recordSummary(source, view)),
    page,
  };
}

/** Internal common observation for the MCP and editor board projections. */
export async function observeSafePiBoard(
  facade: ObjectFacade,
  request: SafePiBoardRequest,
  signal?: AbortSignal,
) {
  const id = canonicalId(request.piId);
  const view = await observation(facade, request, signal);
  const { inventory, scopes } = view;
  const pi = inventory.get("safe_pi", id);
  const scope = scopes.pi(id);
  const belongs = (source: PlanningSource) => piIncludes(scopes.of(source), scope);
  const records = inventory.planning.filter(
    (source) =>
      belongs(source) &&
      [
        "safe_team",
        "safe_iteration",
        "safe_objective",
        "safe_observation",
        "safe_risk",
        "safe_assignment",
      ].includes(source.type),
  );
  return { view, id, pi, scope, records, findings: matchingFindings(view, belongs) };
}

export async function readSafePiBoard(
  facade: ObjectFacade,
  request: SafePiBoardRequest,
  signal?: AbortSignal,
) {
  const { view, id, pi, scope, records, findings } = await observeSafePiBoard(
    facade,
    request,
    signal,
  );
  const { inventory } = view;
  const { values, page } = view.page(records);
  return {
    pi: pi
      ? { state: "observed", ...recordSummary(pi, view) }
      : selection(inventory, "safe_pi", id),
    art: scope.artId === undefined ? null : selection(inventory, "safe_art", scope.artId),
    project:
      scope.projectIds[0] === undefined
        ? null
        : selection(inventory, "project", scope.projectIds[0]),
    ...coverage(view, findings, pi !== undefined),
    ...findingPreview(findings),
    records: values.map((source) => recordSummary(source, view)),
    page,
  };
}

export async function readSafeOutcomeHistory(
  facade: ObjectFacade,
  request: SafeOutcomeHistoryRequest,
  signal?: AbortSignal,
) {
  if (!isSafeAvailable(facade))
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "Reading history requires the canonical SAFe observation sources.",
    );
  const id = canonicalId(request.objectiveId);
  const view = await observation(facade, request, signal);
  const { inventory } = view;
  const objective = inventory.get("safe_objective", id);
  const belongs = (source: PlanningSource): source is SafeSource<"safe_observation"> =>
    source.type === "safe_observation" && source.object.relations.objective === id;
  const findings = matchingFindings(
    view,
    (source) => belongs(source) || (source.type === "safe_objective" && source.id === id),
  );
  const sorted = inventory.planning
    .filter(belongs)
    .sort(
      (a, b) =>
        Date.parse(b.object.observedAt) - Date.parse(a.object.observedAt) ||
        compareSafeIds(a.id, b.id),
    );
  const { values, page } = view.page(sorted);
  return {
    objective: selection(inventory, "safe_objective", id),
    metric: objective?.object.metric ?? null,
    legacyAssessment: objective?.object.assessment ?? null,
    ...coverage(view, findings, objective !== undefined),
    ...findingPreview(findings),
    records: values.map((source) => {
      const { author, observedAt, measuredValue, target, objectiveChecksum, note, evidences } =
        source.object;
      return {
        ...sourceSummary(source),
        author,
        observedAt,
        measuredValue,
        target,
        objectiveChecksum,
        note,
        evidences,
        followUpWorkItems: (source.object.relations.followUpWorkItems ?? []).map((workId) => {
          const work = inventory.get("work_item", workId);
          return {
            type: "work_item" as const,
            id: workId,
            state: work ? ("observed" as const) : inventory.unresolved("work_item", workId),
            title: work?.object.title ?? null,
            status: work?.object.status ?? null,
            retiredAt: work?.object.retiredAt?.toISOString() ?? null,
          };
        }),
      };
    }),
    page,
  };
}

export async function rankSafeWsjf(
  facade: ObjectFacade,
  request: SafeWsjfRequest,
  signal?: AbortSignal,
) {
  const id = canonicalId(request.piId);
  if (!Schema.is(SafeWsjfCohortSchema)(request.cohort))
    throw new FrameworkError("VALIDATION_ERROR", "Supply a valid WSJF cohort.");
  const view = await observation(facade, request, signal);
  const scope = view.scopes.pi(id);
  const findings = matchingFindings(view, (source) => piIncludes(view.scopes.of(source), scope));
  const pi = selection(view.inventory, "safe_pi", id);
  const diagnostics = coverage(view, findings, pi.state === "observed");
  type Candidate = {
    source: SafeSource<"safe_assignment">;
    target: ReturnType<typeof assignmentTarget>;
    inputs: SafeSource<"safe_assignment">["object"]["wsjf"] | null;
    score: number | null;
    reason?:
      | "scope-unresolved"
      | "planning-findings"
      | "target-retired"
      | "cohort-unspecified"
      | "inputs-incomplete";
  };
  const candidates = view.inventory.planning
    .flatMap<Candidate>((source) => {
      if (
        source.type !== "safe_assignment" ||
        source.object.relations.pi !== id ||
        source.object.retiredAt !== null
      )
        return [];
      const target = assignmentTarget(source.object);
      const wsjf = source.object.wsjf;
      if (wsjf && wsjf.cohort !== request.cohort) return [];
      const result = { source, target, inputs: wsjf ?? null };
      const key = safeKey(source.type, source.id);
      if (pi.state !== "observed" || !view.validation.inspected.has(key))
        return [{ ...result, score: null, reason: "scope-unresolved" }];
      if (view.validation.invalid.has(key))
        return [{ ...result, score: null, reason: "planning-findings" }];
      if (view.inventory.get(target.type, target.id)?.object.retiredAt != null)
        return [{ ...result, score: null, reason: "target-retired" }];
      if (!wsjf) return [{ ...result, score: null, reason: "cohort-unspecified" }];
      const { businessValue, timeCriticality, riskReductionOpportunityEnablement, jobSize } = wsjf;
      if (
        businessValue === undefined ||
        timeCriticality === undefined ||
        riskReductionOpportunityEnablement === undefined ||
        jobSize === undefined
      )
        return [{ ...result, score: null, reason: "inputs-incomplete" }];
      return [
        {
          ...result,
          score: (businessValue + timeCriticality + riskReductionOpportunityEnablement) / jobSize,
        },
      ];
    })
    .sort(
      (a, b) =>
        (b.score ?? -1) - (a.score ?? -1) ||
        compareSafeIds(a.target.type, b.target.type) ||
        compareSafeIds(a.target.id, b.target.id) ||
        compareSafeIds(a.source.id, b.source.id),
    );
  const { values, page } = view.page(candidates);
  return {
    pi,
    cohort: request.cohort,
    formula: "(businessValue + timeCriticality + riskReductionOpportunityEnablement) / jobSize",
    ...diagnostics,
    ...findingPreview(findings),
    provisional: !diagnostics.complete,
    records: values.map(({ source, target, score, inputs, reason }, index) => ({
      assignment: sourceSummary(source),
      target,
      inputs,
      score,
      reason,
      rank: score === null ? null : page.offset + index + 1,
    })),
    page,
  };
}

export async function validateSafe(
  facade: ObjectFacade,
  request: SafeValidateRequest,
  signal?: AbortSignal,
) {
  if (request.piId !== undefined && request.projectId !== undefined)
    throw new FrameworkError("VALIDATION_ERROR", "Choose at most one project or PI.");
  const piId = request.piId === undefined ? undefined : canonicalId(request.piId);
  const projectId = request.projectId === undefined ? undefined : canonicalId(request.projectId);
  const view = await observation(facade, request, signal);
  const root =
    piId !== undefined
      ? selection(view.inventory, "safe_pi", piId)
      : projectId !== undefined
        ? selection(view.inventory, "project", projectId)
        : null;
  const pi = piId === undefined ? undefined : view.scopes.pi(piId);
  const findings = matchingFindings(view, (source) => {
    const scope = view.scopes.of(source);
    if (pi) return piIncludes(scope, pi);
    if (projectId !== undefined)
      return projectIncludes(scope, projectId) || scope.projectIds.length === 0;
    return true;
  });
  const diagnostics = coverage(view, findings, root === null || root.state === "observed");
  const { values, page } = view.page(findings);
  const errors = findings.filter((finding) => finding.severity === "error").length;
  return {
    root,
    ...diagnostics,
    valid: errors > 0 ? false : diagnostics.complete ? true : null,
    errors,
    unknown: findings.length - errors,
    findings: values,
    page,
  };
}

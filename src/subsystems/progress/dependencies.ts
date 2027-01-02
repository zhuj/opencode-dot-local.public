import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ReadObject, StoredObject } from "../../lib/types.ts";
import {
  type Dependency,
  type DependencyInput,
  DependencySchema,
  type PlanningMilestone,
  PlanningMilestoneSchema,
  type PlanningSyncPoint,
  PlanningSyncPointSchema,
  type ReadinessInput,
  type WorkItem,
  WorkItemSchema,
} from "./schemas.ts";
import type { CompleteWorkItem } from "./source.ts";

export interface ProgressFinding {
  readonly code:
    | "CYCLE"
    | "MISSING_TARGET"
    | "PARTIAL_TARGET"
    | "UNVERIFIED_TARGET"
    | "GRAPH_LIMIT";
  readonly ids: readonly string[];
  readonly message: string;
}
export interface DependencyState {
  readonly id: string;
  readonly targetType: Dependency["targetType"];
  readonly dependencyType: Dependency["type"];
  readonly lagDays: number;
  readonly state:
    | "ready"
    | "waiting"
    | "verification-pending"
    | "missing"
    | "partial"
    | "unverified";
  readonly status?: WorkItem["status"];
  readonly verificationState?: WorkItem["verification"]["state"];
}

export type ProgressDependencyRecord = WorkItem | PlanningMilestone | PlanningSyncPoint;
export type CompleteProgressRecord = StoredObject<ProgressDependencyRecord> &
  Pick<ReadObject, "assurance">;

type ProgressRecordSchema =
  | typeof WorkItemSchema
  | typeof PlanningMilestoneSchema
  | typeof PlanningSyncPointSchema;
const schemasByType: Readonly<Record<string, ProgressRecordSchema>> = {
  work_item: WorkItemSchema,
  planning_milestone: PlanningMilestoneSchema,
  planning_sync_point: PlanningSyncPointSchema,
};

interface ProgressGraphItem {
  readonly type: string;
  readonly id: string;
  readonly status: WorkItem["status"];
  readonly verification: WorkItem["verification"];
  readonly dependencies: readonly Dependency[];
  readonly parent?: string | null;
}

function graphItem(type: string, object: ProgressDependencyRecord): ProgressGraphItem {
  return {
    type,
    id: object.id,
    status: object.status,
    verification: object.verification,
    dependencies: object.relations.dependencies,
    ...(type === "work_item" ? { parent: (object as WorkItem).relations.parent } : {}),
  };
}

function progressDiagnostic(
  type: string,
  stored: ReadObject,
): { readonly kind: "partial" | "unverified" } | undefined {
  const schema = schemasByType[type];
  if (!schema || stored.partial || !Schema.is(schema)(stored.object)) return { kind: "partial" };
  if (stored.assurance !== undefined) return { kind: "unverified" };
  return undefined;
}

/** All typed dependency target ids, in stored order. */
export function dependencyTargetIds(dependencies: readonly Dependency[]): string[] {
  return dependencies.map((dependency) => dependency.targetId);
}

/** FS dependencies are the blocking kind; SS/FF/SF never block readiness. */
export function blockingDependencies(dependencies: readonly Dependency[]): Dependency[] {
  return dependencies.filter((dependency) => dependency.type === "FS");
}

export function blockingDependencyIds(dependencies: readonly Dependency[]): string[] {
  return dependencyTargetIds(blockingDependencies(dependencies));
}

/** Blocking dependency ids that name work items (the historical task/workflow blocker shape). */
export function blockingWorkItemDependencyIds(dependencies: readonly Dependency[]): string[] {
  return dependencyTargetIds(
    dependencies.filter(
      (dependency) => dependency.type === "FS" && dependency.targetType === "work_item",
    ),
  );
}

/**
 * Normalize request-side dependency inputs at a write boundary: canonicalize
 * ids, default type/lag, drop exact duplicate triples (the historical
 * forgiving writer behavior), and hard-reject self-dependencies and
 * out-of-endpoint owners/targets. Stored records still reject duplicate
 * triples through DependenciesSchema.
 */
export function normalizeDependencies(
  ownerType: string,
  ownerId: string,
  inputs: readonly (DependencyInput | Dependency)[],
): Dependency[] {
  if (!["work_item", "planning_milestone", "planning_sync_point"].includes(ownerType))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `Dependencies are not allowed on a ${ownerType} record.`,
    );
  const normalized: Dependency[] = [];
  const seen = new Set<string>();
  for (const input of inputs) {
    if (
      input === null ||
      typeof input !== "object" ||
      typeof input.targetType !== "string" ||
      typeof input.targetId !== "string"
    )
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Each dependency must be a typed object {targetType, targetId, type?, lagDays?}.",
      );
    const dependency: Dependency = {
      targetType: input.targetType,
      targetId: input.targetId.toLowerCase(),
      type: input.type ?? "FS",
      lagDays: input.lagDays ?? 0,
    };
    if (!Schema.is(DependencySchema)(dependency))
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Invalid dependency: targetId must match targetType, type must be FS/SS/FF/SF and lagDays must be within [-36500, 36500].",
      );
    if (dependency.targetType === ownerType && dependency.targetId === ownerId.toLowerCase())
      throw new FrameworkError("VALIDATION_ERROR", "A record cannot depend on itself.");
    const triple = `${dependency.targetType}:${dependency.targetId}:${dependency.type}`;
    if (seen.has(triple)) continue;
    seen.add(triple);
    normalized.push(dependency);
  }
  if (normalized.length > 100)
    throw new FrameworkError("VALIDATION_ERROR", "A record may carry at most 100 dependencies.");
  return normalized;
}

/**
 * Readiness inputs live only on sync points, and their targets are work
 * items or milestones (enforced by ReadinessInputSchema's targetType, which
 * cannot name a sync point, so a self-input is unrepresentable). Normalize ids.
 */
export function normalizeReadinessInputs(
  ownerType: string,
  _ownerId: string,
  inputs: readonly ReadinessInput[],
): ReadinessInput[] {
  if (ownerType !== "planning_sync_point")
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `Readiness inputs are not allowed on a ${ownerType} record.`,
    );
  if (inputs.length > 50)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "A sync point may carry at most 50 readiness inputs.",
    );
  return inputs.map((input) => ({ ...input, targetId: input.targetId.toLowerCase() }));
}

const nodeKey = (type: string, id: string): string => `${type}:${id}`;

/** Parent pointers and dependencies are separate graphs: a parent may legitimately depend on a child. */
function relationCycles(items: ReadonlyMap<string, ProgressGraphItem>): ProgressFinding[] {
  const findings: ProgressFinding[] = [];
  for (const kind of ["parent", "dependencies"] as const) {
    const finished = new Set<string>();
    const visiting = new Set<string>();
    function visit(key: string, trail: readonly string[]): readonly string[] | undefined {
      if (visiting.has(key)) return [...trail, key];
      if (finished.has(key)) return undefined;
      const item = items.get(key);
      if (!item) return undefined;
      visiting.add(key);
      const targets =
        kind === "parent"
          ? item.parent
            ? [nodeKey("work_item", item.parent)]
            : []
          : item.dependencies.map((dependency) =>
              nodeKey(dependency.targetType, dependency.targetId.toLowerCase()),
            );
      for (const target of targets) {
        const cycle = visit(target, [...trail, key]);
        if (cycle) return cycle;
      }
      visiting.delete(key);
      finished.add(key);
      return undefined;
    }
    for (const key of items.keys()) {
      const cycle = visit(key, []);
      if (cycle) {
        findings.push({
          code: "CYCLE",
          ids: cycle,
          message: `${kind} cycle detected; no readiness is implied.`,
        });
        break;
      }
    }
  }
  return findings;
}

/** The bound limits source reads, not claims of graph completeness. Missing/partial targets stay unknown. */
export async function inspectProgressGraph(
  facade: ObjectFacade,
  root: CompleteProgressRecord,
  signal?: AbortSignal,
) {
  const rootType = root.type;
  const sources = new Map<string, ReadObject | null>([[nodeKey(rootType, root.object.id), root]]);
  const findings: ProgressFinding[] = [];
  const finished = new Set<string>();
  const items = new Map<string, ProgressGraphItem>();
  async function visit(type: string, id: string): Promise<void> {
    signal?.throwIfAborted();
    const key = nodeKey(type, id);
    if (finished.has(key)) return;
    if (!sources.has(key)) {
      if (sources.size >= 200) {
        if (!findings.some((finding) => finding.code === "GRAPH_LIMIT"))
          findings.push({
            code: "GRAPH_LIMIT",
            ids: [id],
            message:
              "Graph inspection stopped at 200 source objects; remaining targets are unknown.",
          });
        return;
      }
      try {
        sources.set(key, await facade.get(type, id, signal));
      } catch (error) {
        if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
        sources.set(key, null);
      }
    }
    const source = sources.get(key);
    finished.add(key);
    if (!source) {
      findings.push({
        code: "MISSING_TARGET",
        ids: [id],
        message: `Referenced ${type} is missing.`,
      });
      return;
    }
    const diagnostic = progressDiagnostic(type, source);
    if (diagnostic) {
      findings.push({
        code: diagnostic.kind === "unverified" ? "UNVERIFIED_TARGET" : "PARTIAL_TARGET",
        ids: [id],
        message:
          diagnostic.kind === "unverified"
            ? "Source identity is unverified; graph completeness is unknown."
            : "Referenced record is partial or invalid; status is unknown.",
      });
      return;
    }
    const item = graphItem(type, source.object as ProgressDependencyRecord);
    items.set(key, item);
    if (item.parent) await visit("work_item", item.parent);
    for (const dependency of item.dependencies)
      await visit(dependency.targetType, dependency.targetId.toLowerCase());
  }
  await visit(rootType, root.object.id);
  findings.push(...relationCycles(items));
  const rootDependencies = (root.object as ProgressDependencyRecord).relations.dependencies;
  const dependencies: DependencyState[] = rootDependencies.map((dependency) => {
    const base = {
      id: dependency.targetId,
      targetType: dependency.targetType,
      dependencyType: dependency.type,
      lagDays: dependency.lagDays,
    };
    const key = nodeKey(dependency.targetType, dependency.targetId.toLowerCase());
    const source = sources.get(key);
    if (source === undefined) return { ...base, state: "unverified" as const };
    if (source === null) return { ...base, state: "missing" as const };
    const diagnostic = progressDiagnostic(dependency.targetType, source);
    if (diagnostic) {
      const state: DependencyState["state"] =
        diagnostic.kind === "unverified" ? "unverified" : "partial";
      return { ...base, state };
    }
    const item = graphItem(dependency.targetType, source.object as ProgressDependencyRecord);
    const state: DependencyState["state"] =
      item.status !== "completed"
        ? "waiting"
        : item.verification.state !== "passed" ||
            (!item.verification.evidence && !item.verification.testResult)
          ? "verification-pending"
          : "ready";
    return {
      ...base,
      state,
      status: item.status,
      verificationState: item.verification.state,
    };
  });
  const blocking = dependencies.filter((dependency) => dependency.dependencyType === "FS");
  return {
    dependencies,
    dependencyReadiness:
      findings.some((finding) => finding.code === "CYCLE") ||
      blocking.some((dependency) => dependency.state !== "ready")
        ? "not-ready"
        : findings.length > 0
          ? "unknown"
          : "ready",
    findings,
    graphComplete: findings.length === 0,
  };
}

export async function guardProgressDependencies(
  facade: ObjectFacade,
  candidate: CompleteProgressRecord,
  signal?: AbortSignal,
): Promise<void> {
  const graph = await inspectProgressGraph(facade, candidate, signal);
  const failures = graph.findings.filter(
    (finding) => finding.code === "CYCLE" || finding.code === "GRAPH_LIMIT",
  );
  if (failures.length)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Progress relations must be acyclic within the bounded source inspection.",
      { findings: failures },
    );
}

export async function guardProgressRelations(
  facade: ObjectFacade,
  candidate: CompleteWorkItem,
  signal?: AbortSignal,
): Promise<void> {
  await guardProgressDependencies(facade, candidate, signal);
}

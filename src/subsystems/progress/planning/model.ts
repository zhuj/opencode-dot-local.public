import type {
  DependencyType,
  GateDecision,
  GatePolicy,
  PlanningClause,
  PlanningDiagnostic,
  PlanningDocument,
  PlanningEntity,
  PlanningGate,
  PlanningModel,
  PlanningNativeDependency,
  PlanningProfile,
  PlanningReadinessInput,
  PlanningRelationship,
  PlanningRow,
} from "./contracts.ts";
import {
  type PlanningEdgeKind,
  planningKind,
  planningNativeKindForSourceType,
  planningNodeKind,
  planningRelationshipKind,
} from "./vocabulary.ts";

export type * from "./contracts.ts";
export * from "./vocabulary.ts";

const DAY = 86_400_000;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
function dateExtent(rows: readonly PlanningRow[]) {
  let startDate: string | null = null,
    finishDate: string | null = null,
    scheduled = 0;
  for (const row of rows)
    if (row.startDate !== null && row.finishDate !== null) {
      scheduled++;
      if (startDate === null || row.startDate < startDate) startDate = row.startDate;
      if (finishDate === null || row.finishDate > finishDate) finishDate = row.finishDate;
    }
  return { startDate, finishDate, scheduled };
}
export function isPlanningDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const instant = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(instant.getTime()) && instant.toISOString().slice(0, 10) === value;
}
export const planningDay = (value: unknown): number | null =>
  isPlanningDate(value) ? Date.parse(`${value}T00:00:00.000Z`) / DAY : null;
export function shiftPlanningDate(date: string, days: number): string {
  const start = planningDay(date);
  if (start === null || !Number.isSafeInteger(days))
    throw new Error("Use a valid calendar date and a whole number of calendar days.");
  const timestamp = (start + days) * DAY;
  if (!Number.isFinite(timestamp))
    throw new Error("The resulting date is outside the supported calendar.");
  const result = new Date(timestamp).toISOString().slice(0, 10);
  if (!isPlanningDate(result))
    throw new Error("The resulting date must remain between years 0001 and 9999.");
  return result;
}
export const inclusiveDateDuration = (start: string, finish: string): number => {
  const left = planningDay(start),
    right = planningDay(finish);
  if (left === null || right === null || right < left)
    throw new Error("Use an ordered pair of calendar dates.");
  return right - left + 1;
};
/** Retained evidence binds exact source bytes or milestone fields; it is not an execution authorization. */
export function planningTargetBinding(entity: PlanningEntity): Record<string, unknown> {
  if (
    entity.properties.sourceType === "work_item" ||
    planningNativeKindForSourceType(entity.properties.sourceType) !== undefined
  )
    return {
      id: entity.id,
      type: entity.type,
      sourceId: entity.properties.sourceId,
      sourceChecksum: entity.properties.sourceChecksum,
    };
  return {
    id: entity.id,
    type: entity.type,
    label: entity.label,
    properties: { ...entity.properties },
  };
}
/** Index projected entities by native source identity (`sourceType`/`sourceId` properties). */
export function planningSourceIndex(
  document: PlanningDocument,
): ReadonlyMap<string, PlanningEntity> {
  const index = new Map<string, PlanningEntity>();
  for (const entity of Object.values(document.entities)) {
    const sourceType = entity.properties.sourceType,
      sourceId = entity.properties.sourceId;
    if (typeof sourceType === "string" && typeof sourceId === "string")
      index.set(`${sourceType}:${sourceId.toLowerCase()}`, entity);
  }
  return index;
}

export function resolvePlanningSourceEntity(
  document: PlanningDocument,
  targetType: string,
  targetId: string,
): PlanningEntity | undefined {
  return planningSourceIndex(document).get(`${targetType}:${targetId.toLowerCase()}`);
}

export function planningNativeDependenciesOf(
  entity: PlanningEntity,
): readonly PlanningNativeDependency[] {
  const value = entity.metadata?.planningDependencies;
  return Array.isArray(value) ? (value as PlanningNativeDependency[]) : [];
}

export function planningReadinessInputsOf(
  entity: PlanningEntity,
): readonly PlanningReadinessInput[] {
  const value = entity.metadata?.readinessInputs;
  return Array.isArray(value) ? (value as PlanningReadinessInput[]) : [];
}

/**
 * Evaluate a syncpoint gate over its native readiness inputs. `resolveTarget`
 * rebinds each input to the current projected entity; a decision is pinned
 * only when its recorded `pinnedTarget` still stabilizes equal to the current
 * target binding, exactly as the legacy edge-metadata semantics behaved.
 */
export function evaluatePlanningGate(
  node: PlanningEntity,
  inputs: readonly PlanningReadinessInput[],
  resolveTarget: (targetType: string, targetId: string) => PlanningEntity | undefined,
): PlanningGate {
  const policy: GatePolicy = ["all", "any", "quorum"].includes(String(node.properties.policy))
    ? (node.properties.policy as GatePolicy)
    : "all";
  const clauses: PlanningClause[] = inputs.map((input, index) => {
    const targetType = typeof input?.targetType === "string" ? input.targetType : "";
    const targetId = typeof input?.targetId === "string" ? input.targetId : "";
    const target = targetType && targetId ? resolveTarget(targetType, targetId) : undefined;
    const decision = typeof input?.decision === "string" ? input.decision : "pending";
    // Staleness compares the profile-independent pin subset
    // ({sourceType, sourceId, sourceChecksum}) written by the native relations
    // endpoint; legacy full bindings carrying those fields compare identically.
    const pinned =
      object(input?.pinnedTarget) &&
      target !== undefined &&
      typeof input.pinnedTarget.sourceId === "string" &&
      typeof input.pinnedTarget.sourceChecksum === "string" &&
      input.pinnedTarget.sourceId === target.properties.sourceId &&
      input.pinnedTarget.sourceChecksum === target.properties.sourceChecksum;
    const validDecision =
      decision === "pending" || decision === "accepted" || decision === "rejected";
    const state =
      !target || !validDecision
        ? "unknown"
        : decision === "pending"
          ? "pending"
          : !pinned
            ? "stale"
            : (decision as GateDecision);
    return {
      relationshipId:
        targetType && targetId
          ? `native-readiness:${node.id}:${targetType}:${targetId.toLowerCase()}`
          : `native-readiness:${node.id}:${index}`,
      targetId: target?.id ?? targetId,
      label: target?.label ?? targetId,
      required: input?.required !== false,
      state,
      evidence: typeof input?.evidence === "string" ? input.evidence : null,
    };
  });
  const required = clauses.filter((clause) => clause.required);
  const accepted = required.filter((clause) => clause.state === "accepted").length;
  const rejected = required.filter((clause) => clause.state === "rejected").length;
  const unknown = required.length - accepted - rejected;
  const threshold =
    policy === "all" ? required.length : policy === "any" ? 1 : Number(node.properties.quorum ?? 1);
  const state =
    !required.length ||
    !Number.isSafeInteger(threshold) ||
    threshold < 1 ||
    threshold > required.length
      ? "indeterminate"
      : accepted >= threshold
        ? "satisfied"
        : accepted + unknown < threshold
          ? "not-satisfied"
          : "indeterminate";
  return {
    state,
    policy,
    threshold,
    required: required.length,
    accepted,
    rejected,
    unknown,
    clauses,
  };
}
export interface NativeDependencyLinkResult {
  readonly links: readonly (PlanningRelationship & { kind: "precedes" })[];
  readonly missing: readonly {
    readonly ownerId: string;
    readonly linkId: string;
    readonly targetType: string;
    readonly targetId: string;
  }[];
}

const nativeDependencyType = (entry: PlanningNativeDependency): DependencyType | undefined =>
  (["FS", "SS", "FF", "SF"] as const).includes(entry.type as DependencyType)
    ? (entry.type as DependencyType)
    : undefined;

/**
 * Synthesize planning precedes links from native metadata dependencies.
 * Storage direction is dependent -> prerequisite; planning links run
 * predecessor -> dependent. Shape-invalid entries are skipped here and
 * reported by validatePlanning; unresolved targets produce no link.
 */
export function synthesizeNativeDependencyLinks(
  document: PlanningDocument,
): NativeDependencyLinkResult {
  const index = planningSourceIndex(document);
  const links: (PlanningRelationship & { kind: "precedes" })[] = [];
  const missing: NativeDependencyLinkResult["missing"][number][] = [];
  const seen = new Set<string>();
  for (const owner of Object.values(document.entities)) {
    for (const entry of planningNativeDependenciesOf(owner)) {
      const dependencyType = object(entry) ? nativeDependencyType(entry) : undefined;
      if (
        !dependencyType ||
        typeof entry.targetType !== "string" ||
        typeof entry.targetId !== "string" ||
        !Number.isSafeInteger(entry.lagDays) ||
        Math.abs(entry.lagDays) > 36_500
      )
        continue;
      const type = dependencyType;
      const linkId = `native-dep:${owner.id}:${entry.targetType}:${entry.targetId.toLowerCase()}:${type}`;
      if (seen.has(linkId)) continue;
      seen.add(linkId);
      const target = index.get(`${entry.targetType}:${entry.targetId.toLowerCase()}`);
      if (!target) {
        missing.push({
          ownerId: owner.id,
          linkId,
          targetType: entry.targetType,
          targetId: entry.targetId,
        });
        continue;
      }
      links.push({
        id: linkId,
        type: "precedes",
        sourceId: target.id,
        targetId: owner.id,
        properties: { dependency: type, lagDays: entry.lagDays },
        kind: "precedes",
      });
    }
  }
  return { links, missing };
}

function graph(document: PlanningDocument, profile: PlanningProfile) {
  const kinds = new Map(
    Object.values(document.entities).flatMap((node) => {
      const kind = planningKind(node, profile);
      return kind ? [[node.id, kind] as const] : [];
    }),
  );
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  // Document precedes/requires edges are vestigial now: dependencies and
  // readiness live on native sources and are synthesized below / read from
  // metadata. Legacy edges are ignored (doctor conversion is a later phase).
  const edges = Object.values(document.relationships).flatMap((edge) => {
    const kind = planningRelationshipKind(edgeTypes.get(edge.type), profile.id);
    return kind && kind !== "precedes" && kind !== "requires" ? [{ ...edge, kind }] : [];
  });
  const native = synthesizeNativeDependencyLinks(document);
  const children = new Map<string, (PlanningRelationship & { kind: PlanningEdgeKind })[]>();
  const parents = new Map<string, (PlanningRelationship & { kind: PlanningEdgeKind })[]>();
  for (const edge of edges)
    if (edge.kind === "contains") {
      const list = children.get(edge.sourceId) ?? [];
      list.push(edge);
      children.set(edge.sourceId, list);
      const incoming = parents.get(edge.targetId) ?? [];
      incoming.push(edge);
      parents.set(edge.targetId, incoming);
    }
  for (const list of children.values())
    list.sort(
      (a, b) =>
        Number(a.properties.order ?? 0) - Number(b.properties.order ?? 0) ||
        compare(a.targetId, b.targetId),
    );
  return {
    kinds,
    edges,
    children,
    parents,
    nativeLinks: native.links,
    missingNativeTargets: native.missing,
  };
}

/** Shared validation also runs for generic graph edits, source observations and MCP mutations. */
export function validatePlanning(
  document: PlanningDocument,
  profile: PlanningProfile,
): PlanningDiagnostic[] {
  const nodeTypes = new Set(
    profile.nodeTypes.filter((type) => planningNodeKind(type, profile.id)).map((type) => type.id),
  );
  const edgeTypes = new Set(
    profile.edgeTypes
      .filter((type) => planningRelationshipKind(type, profile.id))
      .map((type) => type.id),
  );
  const hasNativeCarriers = Object.values(document.entities).some(
    (node) =>
      Array.isArray(node.metadata?.planningDependencies) ||
      Array.isArray(node.metadata?.readinessInputs),
  );
  if (
    !hasNativeCarriers &&
    !Object.values(document.entities).some((node) => nodeTypes.has(node.type)) &&
    !Object.values(document.relationships).some((edge) => edgeTypes.has(edge.type))
  )
    return [];
  const { kinds, edges, children, parents, nativeLinks } = graph(document, profile);
  if (!edges.length && !hasNativeCarriers && ![...kinds.values()].some((kind) => kind !== "task"))
    return [];
  const diagnostics: PlanningDiagnostic[] = [];
  const report = (
    code: string,
    message: string,
    ids: string[],
    severity: PlanningDiagnostic["severity"] = "error",
  ) => {
    if (diagnostics.length < 100) diagnostics.push({ code, message, elementIds: ids, severity });
  };
  const dates = (node: PlanningEntity | PlanningRelationship, keys: string[]) => {
    for (const key of keys)
      if (node.properties[key] !== undefined && !isPlanningDate(node.properties[key]))
        report(
          "planning_invalid_date",
          `${key} must be a real YYYY-MM-DD calendar date or omitted.`,
          [node.id],
        );
  };
  for (const [id, kind] of kinds) {
    const node = document.entities[id];
    if (!node) continue;
    if (kind === "scope") {
      dates(node, ["horizonStart", "horizonFinish", "statusDate"]);
      if (
        isPlanningDate(node.properties.horizonStart) &&
        isPlanningDate(node.properties.horizonFinish) &&
        node.properties.horizonStart > node.properties.horizonFinish
      )
        report("planning_invalid_horizon", "The planning horizon must be ordered.", [id]);
    }
    if (kind === "milestone" || kind === "syncpoint") dates(node, ["date"]);
    if (
      kind === "milestone" &&
      node.properties.state === "reached" &&
      !(typeof node.properties.evidence === "string" && node.properties.evidence.trim())
    )
      report(
        "planning_milestone_evidence",
        "A reached milestone requires an explicit evidence note.",
        [id],
      );
    if (
      kind === "syncpoint" &&
      node.properties.quorum !== undefined &&
      (!Number.isSafeInteger(node.properties.quorum) ||
        Number(node.properties.quorum) < 1 ||
        Number(node.properties.quorum) > 10_000)
    )
      report("planning_invalid_quorum", "Quorum must be a whole number from 1 to 10000.", [id]);
    if (kind === "phase" && (parents.get(id)?.length ?? 0) > 1)
      report(
        "planning_phase_parent",
        "A phase has one planning parent. Reuse tasks across scopes instead of sharing a phase hierarchy.",
        [id],
      );
  }
  const schedules = new Set<string>();
  for (const edge of edges) {
    const source = kinds.get(edge.sourceId),
      target = kinds.get(edge.targetId);
    if (!source || !target) {
      report(
        "planning_invalid_endpoint",
        "Planning edges require planning objects or complete canonical queued tasks.",
        [edge.id, edge.sourceId, edge.targetId],
      );
      continue;
    }
    if (edge.sourceId === edge.targetId)
      report("planning_self_link", "A planning relationship must use distinct objects.", [edge.id]);
    if (edge.kind === "contains") {
      if (!["scope", "phase"].includes(source) || target === "scope")
        report(
          "planning_invalid_hierarchy",
          "A scope or phase can group phases, tasks, milestones and synchronization points.",
          [edge.id],
        );
      if (
        edge.properties.order !== undefined &&
        (!Number.isSafeInteger(edge.properties.order) || Number(edge.properties.order) < 0)
      )
        report("planning_invalid_order", "Sibling order must be a nonnegative whole number.", [
          edge.id,
        ]);
    }
    if (edge.kind === "schedules") {
      if (source !== "scope" || target !== "task")
        report(
          "planning_invalid_schedule",
          "A schedule belongs to one scope and references an existing canonical task.",
          [edge.id],
        );
      if (schedules.has(edge.targetId))
        report(
          "planning_duplicate_schedule",
          "A canonical task has at most one planned date window in a model.",
          [edge.id, edge.targetId],
        );
      schedules.add(edge.targetId);
      dates(edge, ["startDate", "finishDate"]);
      const start = edge.properties.startDate,
        finish = edge.properties.finishDate;
      if (
        (start === undefined) !== (finish === undefined) ||
        (isPlanningDate(start) && isPlanningDate(finish) && start > finish)
      )
        report(
          "planning_invalid_window",
          "Set both ordered planned dates together, or clear both to leave the task unscheduled.",
          [edge.id],
        );
    }
  }
  // Native dependencies/readiness carried on projected entity metadata.
  const sourceIndex = planningSourceIndex(document);
  const dependencyKinds = new Set(["task", "milestone", "syncpoint"]);
  for (const [id, kind] of kinds) {
    const node = document.entities[id];
    if (!node) continue;
    const depEntries = node.metadata?.planningDependencies;
    if (Array.isArray(depEntries)) {
      const seen = new Set<string>();
      for (const entry of depEntries as PlanningNativeDependency[]) {
        const shapeOk =
          object(entry) &&
          typeof entry.targetType === "string" &&
          typeof entry.targetId === "string" &&
          entry.targetId.length > 0;
        if (!shapeOk) {
          report(
            "planning_invalid_dependency",
            "A native dependency needs a targetType and targetId.",
            [id],
          );
          continue;
        }
        const dependency = nativeDependencyType(entry);
        if (!dependency) report("planning_invalid_dependency", "Use FS, SS, FF or SF.", [id]);
        if (!Number.isSafeInteger(entry.lagDays) || Math.abs(entry.lagDays) > 36_500)
          report(
            "planning_invalid_lag",
            "Lag must be a whole number of calendar days between -36500 and 36500.",
            [id],
          );
        if (!dependencyKinds.has(kind))
          report(
            "planning_summary_dependency",
            "Link an explicit task, milestone or synchronization point rather than a summary.",
            [id],
          );
        const key = JSON.stringify([entry.targetType, entry.targetId.toLowerCase(), entry.type]);
        if (seen.has(key))
          report(
            "planning_duplicate_constraint",
            "A dependency type can occur only once for the same target. Different types remain distinct constraints.",
            [id],
          );
        seen.add(key);
        const target = sourceIndex.get(`${entry.targetType}:${entry.targetId.toLowerCase()}`);
        if (target) {
          const targetKind = kinds.get(target.id);
          if (!targetKind || !dependencyKinds.has(targetKind))
            report(
              "planning_summary_dependency",
              "Link an explicit task, milestone or synchronization point rather than a summary.",
              [id, target.id],
            );
          if (target.id === id)
            report("planning_self_link", "A planning dependency must use distinct objects.", [id]);
        }
      }
    }
    const readinessEntries = node.metadata?.readinessInputs;
    if (Array.isArray(readinessEntries)) {
      for (const input of readinessEntries as PlanningReadinessInput[]) {
        if (kind !== "syncpoint")
          report(
            "planning_invalid_prerequisite",
            "A synchronization point takes distinct task or milestone readiness inputs.",
            [id],
          );
        if (
          !object(input) ||
          !["work_item", "planning_milestone"].includes(String(input.targetType)) ||
          typeof input.targetId !== "string" ||
          input.targetId.length === 0
        ) {
          report(
            "planning_invalid_prerequisite",
            "A synchronization point takes distinct task or milestone readiness inputs.",
            [id],
          );
          continue;
        }
        const decision = input.decision ?? "pending";
        if (!["pending", "accepted", "rejected"].includes(String(decision)))
          report(
            "planning_invalid_decision",
            "A readiness decision is pending, accepted or rejected.",
            [id],
          );
        if (
          decision !== "pending" &&
          !(typeof input.evidence === "string" && input.evidence.trim())
        )
          report(
            "planning_decision_evidence",
            "An accepted or rejected input requires an evidence or reason note.",
            [id],
          );
      }
    }
  }
  // Each scope resolves a distinct population; alternate scopes may reference the same task.
  for (const [root, kind] of kinds)
    if (kind === "scope" || (kind === "phase" && !parents.has(root))) {
      const visited = new Set<string>([root]),
        pending = [...(children.get(root) ?? [])];
      while (pending.length) {
        const edge = pending.pop();
        if (!edge) break;
        if (visited.has(edge.targetId)) {
          report(
            "planning_duplicate_membership",
            "An object must have one grouping path within a planning scope.",
            [root, edge.targetId, edge.id],
          );
          continue;
        }
        visited.add(edge.targetId);
        pending.push(...(children.get(edge.targetId) ?? []));
      }
    }
  for (const kind of ["contains", "precedes"] as const) {
    const next = new Map<string, string[]>();
    const linkEdges = kind === "contains" ? edges : nativeLinks;
    for (const edge of linkEdges)
      if (edge.kind === kind) {
        const targets = next.get(edge.sourceId) ?? [];
        targets.push(edge.targetId);
        next.set(edge.sourceId, targets);
      }
    const states = new Map<string, number>();
    for (const root of next.keys()) {
      if (states.has(root)) continue;
      const stack = [{ id: root, offset: 0 }];
      states.set(root, 1);
      while (stack.length) {
        const frame = stack[stack.length - 1];
        if (!frame) break;
        const target = next.get(frame.id)?.[frame.offset++];
        if (target === undefined) {
          states.set(frame.id, 2);
          stack.pop();
        } else if (states.get(target) === 1) {
          report("planning_cycle", `The ${kind} graph must be acyclic.`, [frame.id, target]);
        } else if (!states.has(target)) {
          states.set(target, 1);
          stack.push({ id: target, offset: 0 });
        }
      }
    }
  }
  return diagnostics;
}

export function buildPlanningModel(
  document: PlanningDocument,
  profile: PlanningProfile,
  options: { scopeId?: string } = {},
): PlanningModel {
  const { kinds, edges, children, parents, nativeLinks, missingNativeTargets } = graph(
    document,
    profile,
  );
  const scopes = [...kinds]
    .filter(([, kind]) => kind === "scope")
    .map(([id]) => ({ id, label: document.entities[id]?.label ?? id }))
    .sort((a, b) => compare(a.id, b.id));
  const diagnostics = validatePlanning(document, profile);
  const roots = options.scopeId
    ? kinds.get(options.scopeId) === "scope"
      ? [options.scopeId]
      : []
    : [
        ...scopes.map((scope) => scope.id),
        ...[...kinds]
          .filter(([id, kind]) => kind !== "scope" && kind !== "task" && !parents.has(id))
          .map(([id]) => id)
          .sort(compare),
      ];
  if (options.scopeId && !roots.length)
    diagnostics.push({
      code: "planning_scope_not_found",
      severity: "error",
      message: "The requested planning scope does not exist.",
      elementIds: [options.scopeId],
    });
  const scheduleByTask = new Map(
    edges.filter((edge) => edge.kind === "schedules").map((edge) => [edge.targetId, edge]),
  );
  const sourceIndex = planningSourceIndex(document);
  const resolveTarget = (targetType: string, targetId: string) =>
    sourceIndex.get(`${targetType}:${targetId.toLowerCase()}`);
  const rows: PlanningRow[] = [],
    byId = new Map<string, PlanningRow>();
  const pending = roots.toReversed().map((id) => ({
    id,
    parentId: null as string | null,
    parentRelationshipId: null as string | null,
    depth: 0,
    order: 0,
  }));
  while (pending.length) {
    const entry = pending.pop();
    if (!entry) break;
    const node = document.entities[entry.id],
      kind = kinds.get(entry.id);
    if (!node || !kind || byId.has(entry.id)) continue;
    const summary = kind === "scope" || kind === "phase",
      schedule = kind === "task" ? scheduleByTask.get(entry.id) : undefined;
    const startDate =
      kind === "task" ? schedule?.properties.startDate : summary ? undefined : node.properties.date;
    const finishDate =
      kind === "task"
        ? schedule?.properties.finishDate
        : summary
          ? undefined
          : node.properties.date;
    const row: PlanningRow = {
      ...entry,
      kind,
      label: node.label,
      properties: { ...node.properties },
      childIds: (children.get(entry.id) ?? [])
        .filter((edge) => kinds.has(edge.targetId))
        .map((edge) => edge.targetId),
      startDate: isPlanningDate(startDate) ? startDate : null,
      finishDate: isPlanningDate(finishDate) ? finishDate : null,
      scheduleId: schedule?.id ?? null,
      scheduleScopeId: schedule?.sourceId ?? null,
      summary,
      coverage: {
        scheduled: isPlanningDate(startDate) && isPlanningDate(finishDate) ? 1 : 0,
        total: summary ? 0 : 1,
      },
    };
    if (kind === "task") {
      const str = (key: string) =>
        typeof node.properties[key] === "string" ? (node.properties[key] as string) : null;
      row.task = {
        sourceId: String(node.properties.sourceId),
        queueId: String(node.properties.taskQueueId),
        owner: str("taskOwner"),
        status: str("status"),
        deadline: str("taskDeadline"),
        scheduledAt: str("taskScheduledAt"),
        startedAt: str("taskStartedAt"),
        completedAt: str("taskCompletedAt"),
      };
    }
    if (kind === "syncpoint")
      row.gate = evaluatePlanningGate(node, planningReadinessInputsOf(node), resolveTarget);
    rows.push(row);
    byId.set(row.id, row);
    for (const edge of (children.get(entry.id) ?? []).toReversed())
      pending.push({
        id: edge.targetId,
        parentId: entry.id,
        parentRelationshipId: edge.id,
        depth: entry.depth + 1,
        order: Number(edge.properties.order ?? 0),
      });
  }
  for (const row of rows.toReversed())
    if (row.summary) {
      // Validation guarantees one path within each root and a single parent per
      // phase. Reuse child summaries in one bottom-up pass instead of rescanning
      // every descendant of every group (quadratic in a deeply nested plan).
      const values = [...new Set(row.childIds)].flatMap((id) => {
        const child = byId.get(id);
        return child ? [child] : [];
      });
      const extent = dateExtent(values);
      row.startDate = extent.startDate;
      row.finishDate = extent.finishDate;
      row.coverage = values.reduce(
        (total, child) => ({
          scheduled: total.scheduled + child.coverage.scheduled,
          total: total.total + child.coverage.total,
        }),
        { scheduled: 0, total: 0 },
      );
    }
  const selected = new Set(rows.map((row) => row.id));
  // Retain general links in every planning presentation without granting them
  // the scheduling, parentage or readiness semantics of a planning relationship.
  const genericTypes = new Set(
    profile.edgeTypes.filter((type) => type.universalKind).map((type) => type.id),
  );
  const informational = Object.values(document.relationships)
    .filter((edge) => genericTypes.has(edge.type))
    .map((edge) => ({ ...edge, kind: "relates" as const, informational: true }));
  const links = [...edges, ...nativeLinks, ...informational]
    .filter((edge) => selected.has(edge.sourceId) || selected.has(edge.targetId))
    .map((edge) => ({
      ...edge,
      boundary: !selected.has(edge.sourceId) || !selected.has(edge.targetId),
      ...(edge.kind === "precedes"
        ? {
            dependency: (edge.properties.dependency ?? "FS") as DependencyType,
            lagDays: Number(edge.properties.lagDays ?? 0),
          }
        : {}),
    }));
  const boundaryIds = new Set(
    links.flatMap((edge) => [edge.sourceId, edge.targetId]).filter((id) => !selected.has(id)),
  );
  const range = (id: string) => {
    const row = byId.get(id);
    if (row)
      return {
        start: planningDay(row.startDate),
        finish: planningDay(row.finishDate),
        kind: row.kind,
      };
    const node = document.entities[id],
      kind = kinds.get(id),
      schedule = scheduleByTask.get(id);
    return {
      start: planningDay(kind === "task" ? schedule?.properties.startDate : node?.properties.date),
      finish: planningDay(
        kind === "task" ? schedule?.properties.finishDate : node?.properties.date,
      ),
      kind,
    };
  };
  for (const link of links)
    if (link.kind === "precedes") {
      const source = range(link.sourceId),
        target = range(link.targetId);
      const boundary = (value: ReturnType<typeof range>, end: string) =>
        end === "S"
          ? value.start
          : value.finish === null
            ? null
            : value.finish + (value.kind === "task" ? 1 : 0);
      const dependency = link.dependency ?? "FS",
        lagDays = link.lagDays ?? 0;
      const before = boundary(source, dependency.charAt(0)),
        after = boundary(target, dependency.charAt(1));
      if (before === null || after === null)
        diagnostics.push({
          code: "planning_dependency_unknown",
          severity: "warning",
          message:
            "A dependency has an unscheduled endpoint; its date constraint is not yet assessed.",
          elementIds: [link.id, link.sourceId, link.targetId],
        });
      else if (after < before + lagDays)
        diagnostics.push({
          code: "planning_date_conflict",
          severity: "warning",
          message: `${link.dependency} with ${link.lagDays} calendar-day lag conflicts with the authored date windows.`,
          elementIds: [link.id, link.sourceId, link.targetId],
        });
    }
  for (const row of rows)
    if (row.gate?.clauses.some((clause) => clause.state === "stale"))
      diagnostics.push({
        code: "planning_stale_decision",
        severity: "warning",
        message:
          "A readiness input changed after its decision. Review the current input and record a new decision.",
        elementIds: [row.id],
      });
  for (const missing of missingNativeTargets)
    if (selected.has(missing.ownerId))
      diagnostics.push({
        code: "planning_missing_dependency_target",
        severity: "warning",
        message: `Native dependency target ${missing.targetType}/${missing.targetId} is not in this model; no link was synthesized.`,
        elementIds: [missing.linkId, missing.ownerId],
      });
  const leaves = rows.filter((row) => !row.summary),
    extent = dateExtent(leaves);
  return {
    schemaVersion: "planning.v1",
    modelId: document.id,
    revision: document.revision,
    scopeId: options.scopeId ?? null,
    calendar: "calendar-days",
    dateConvention: "inclusive",
    scopes,
    roots,
    rows,
    links,
    boundaryNodes: [...boundaryIds].sort(compare).flatMap((id) => {
      const node = document.entities[id];
      return node ? [structuredClone(node)] : [];
    }),
    diagnostics,
    valid: !diagnostics.some((issue) => issue.severity === "error"),
    summary: {
      tasks: rows.filter((row) => row.kind === "task").length,
      milestones: rows.filter((row) => row.kind === "milestone").length,
      syncpoints: rows.filter((row) => row.kind === "syncpoint").length,
      scheduled: extent.scheduled,
      unscheduled: leaves.length - extent.scheduled,
      startDate: extent.startDate,
      finishDate: extent.finishDate,
    },
  };
}

export function buildPlanningExport(
  snapshot: { document: PlanningDocument; checksum: string },
  profile: PlanningProfile,
  options: { scopeId?: string } = {},
) {
  const planning = buildPlanningModel(snapshot.document, profile, options);
  return {
    ...planning,
    model: {
      id: snapshot.document.id,
      name: snapshot.document.name,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
    },
    semantics: {
      taskIdentity: "canonical work_item; no task copies",
      dateUnit: "calendar day",
      plannedFinish: "inclusive",
      taskWorkflow: "owned by tasks subsystem",
      storyPointTimeConversion: "none",
      gatePurpose: "planning readiness; not execution authorization",
    },
    nodes: planning.rows.flatMap((row) => {
      const node = snapshot.document.entities[row.id];
      return node ? [structuredClone(node)] : [];
    }),
    edges: planning.links.map(
      ({
        kind: _kind,
        boundary: _boundary,
        dependency: _dependency,
        lagDays: _lag,
        informational: _informational,
        ...edge
      }) => edge,
    ),
  };
}

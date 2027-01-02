import {
  buildPlanningModel,
  type DependencyType,
  type GateDecision,
  isPlanningDate,
  PLANNING_SOURCE_TYPES,
  type PlanningNativeDependency,
  type PlanningNodeKind,
  type PlanningReadinessInput,
  planningEdgeType,
  planningKind,
  planningNativeDependenciesOf,
  planningNativeKindForSourceType,
  planningNodeType,
  planningReadinessInputsOf,
} from "../subsystems/progress/planning/model.ts";
import {
  DomainError,
  type ModelDocument,
  type Operation,
  type Profile,
  type Properties,
} from "./contracts.js";
import { planningViewType } from "./packs/planning.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";

function fail(message: string, ...elementIds: string[]): never {
  throw new DomainError(
    "PLANNING_INVALID_OPERATION",
    message,
    [{ code: "PLANNING_INVALID_OPERATION", severity: "error", message, elementIds }],
    422,
  );
}
function node(document: ModelDocument, profile: Profile, id: string) {
  const entity = document.entities[id],
    kind = planningKind(entity, profile);
  if (!entity || !kind) fail("Select a planning object or an existing canonical queued task.", id);
  return { entity, kind };
}
function edgeType(profile: Profile, kind: Parameters<typeof planningEdgeType>[1]): string {
  const value = planningEdgeType(profile, kind);
  if (!value) fail("The planning notation is unavailable.");
  return value;
}
function include(
  viewId: string | undefined,
  entityIds: string[],
  relationshipIds: string[] = [],
): Operation[] {
  if (!viewId || viewId === ALL_VIEW_ID) return [];
  const operations: Operation[] = [];
  for (let index = 0; index < Math.max(entityIds.length, relationshipIds.length); index += 256) {
    const nodes = entityIds.slice(index, index + 256),
      edges = relationshipIds.slice(index, index + 256);
    operations.push({
      kind: "includeObjects",
      viewId,
      ...(nodes.length ? { entityIds: nodes } : {}),
      ...(edges.length ? { relationshipIds: edges } : {}),
      includeRelations: true,
    });
  }
  return operations;
}
function requireUnused(document: ModelDocument, id: string): void {
  if (document.entities[id] || document.relationships[id])
    fail("The requested object ID is already in use.", id);
}
function hierarchy(document: ModelDocument, profile: Profile) {
  const type = edgeType(profile, "contains");
  return Object.values(document.relationships).filter((edge) => edge.type === type);
}
function scopeFor(document: ModelDocument, profile: Profile, id: string): string | undefined {
  const visited = new Set<string>(),
    edges = hierarchy(document, profile);
  let current: string | undefined = id;
  while (current && !visited.has(current)) {
    if (planningKind(document.entities[current], profile) === "scope") return current;
    visited.add(current);
    current = edges.find((edge) => edge.targetId === current)?.sourceId;
  }
  return;
}
function parent(document: ModelDocument, profile: Profile, id: string) {
  const value = node(document, profile, id);
  if (value.kind !== "scope" && value.kind !== "phase")
    fail("Choose a scope or phase as the planning group.", id);
  return value;
}
function containment(
  document: ModelDocument,
  profile: Profile,
  input: { parentId: string; id: string; relationshipId: string },
): Operation {
  parent(document, profile, input.parentId);
  requireUnused(document, input.relationshipId);
  const order =
    Math.max(
      -1,
      ...hierarchy(document, profile)
        .filter((edge) => edge.sourceId === input.parentId)
        .map((edge) => Number(edge.properties.order ?? 0)),
    ) + 1;
  if (!Number.isSafeInteger(order))
    fail("Sibling order cannot be increased further.", input.parentId);
  return {
    kind: "createRelationship",
    relationship: {
      id: input.relationshipId,
      type: edgeType(profile, "contains"),
      sourceId: input.parentId,
      targetId: input.id,
      properties: { order },
    },
  };
}
/**
 * View-only half of scope creation: a new Gantt view including an existing
 * scope entity. Used after a native planning_scope source is written, where
 * the entity already exists in the accepted snapshot.
 */
export function planningCreateScopeViewOperations(
  document: ModelDocument,
  profile: Profile,
  input: { scopeId: string; viewId: string; viewName?: string },
): Operation[] {
  if (document.views[input.viewId]) fail("The requested view ID is already in use.", input.viewId);
  const viewTypeId = planningViewType(profile);
  if (!viewTypeId) fail("The planning Gantt view must be available.");
  return [
    {
      kind: "createView",
      viewId: input.viewId,
      name: input.viewName ?? document.entities[input.scopeId]?.label ?? input.scopeId,
      viewTypeId,
    },
    ...include(input.viewId, [input.scopeId]),
  ];
}

export function planningCreateOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    scopeId: string;
    label: string;
    viewId: string;
    viewName?: string;
    properties?: Properties;
  },
): Operation[] {
  requireUnused(document, input.scopeId);
  if (document.views[input.viewId]) fail("The requested view ID is already in use.", input.viewId);
  const type = planningNodeType(profile, "scope"),
    viewTypeId = planningViewType(profile);
  if (!type || !viewTypeId) fail("The planning notation and Gantt view must be available.");
  return [
    {
      kind: "createEntity",
      entity: { id: input.scopeId, type, label: input.label, properties: { ...input.properties } },
    },
    ...planningCreateScopeViewOperations(document, profile, {
      scopeId: input.scopeId,
      viewId: input.viewId,
      viewName: input.viewName ?? input.label,
    }),
  ];
}
export function planningAddNodeOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    kind: PlanningNodeKind;
    label: string;
    parentId?: string;
    relationshipId?: string;
    properties?: Properties;
    viewId?: string;
  },
): Operation[] {
  requireUnused(document, input.id);
  const type = planningNodeType(profile, input.kind);
  if (!type) {
    // A profile exposing only the native source type for this kind has no
    // diagram-local creation path: attach the existing source entity instead.
    const nativeName = PLANNING_SOURCE_TYPES[input.kind];
    if (
      profile.nodeTypes.some(
        (candidate) =>
          candidate.sourceKind === "dot-local" &&
          candidate.systemId === "progress" &&
          (candidate.localTypeId ?? candidate.id) === nativeName,
      )
    )
      fail(
        `Native ${nativeName} records are source objects; attach the existing entity with the planning attach operation instead of creating a diagram copy.`,
        input.id,
      );
    fail("The requested planning type is unavailable.");
  }
  if (input.kind === "scope" && input.parentId)
    fail("A planning scope is a root, not a child.", input.id);
  const operations: Operation[] = [
    {
      kind: "createEntity",
      entity: { id: input.id, type, label: input.label, properties: { ...input.properties } },
    },
  ];
  if (input.parentId) {
    if (!input.relationshipId) fail("Supply a relationshipId for the grouping edge.");
    operations.push(
      containment(document, profile, {
        parentId: input.parentId,
        id: input.id,
        relationshipId: input.relationshipId,
      }),
    );
  }
  return [
    ...operations,
    ...include(
      input.viewId,
      [input.id, ...(input.parentId ? [input.parentId] : [])],
      input.parentId && input.relationshipId ? [input.relationshipId] : [],
    ),
  ];
}
/**
 * Attach any existing planning entity (canonical task, legacy planning node
 * or native planning source) under a scope or phase. Identity and source
 * fields stay authoritative in their owning subsystem; no copy is created.
 */
export function planningAttachOperations(
  document: ModelDocument,
  profile: Profile,
  input: { entityId: string; parentId: string; relationshipId: string; viewId?: string },
): Operation[] {
  const { kind } = node(document, profile, input.entityId);
  if (kind === "scope")
    fail("A planning scope is a root and cannot be attached under another group.", input.entityId);
  const existing = hierarchy(document, profile).find(
    (edge) => edge.sourceId === input.parentId && edge.targetId === input.entityId,
  );
  if (existing) {
    const { viewId } = input;
    if (!viewId || viewId === ALL_VIEW_ID) return [];
    const view = Object.hasOwn(document.views, viewId) ? document.views[viewId] : undefined;
    if (view && Object.values(view.edges).some((edge) => edge.relationshipId === existing.id))
      return [];
    // Explicit edge inclusion places missing endpoints without restoring unrelated relationships.
    return [
      { kind: "includeObjects", viewId, relationshipIds: [existing.id], includeRelations: false },
    ];
  }
  return [
    containment(document, profile, {
      parentId: input.parentId,
      id: input.entityId,
      relationshipId: input.relationshipId,
    }),
    ...include(input.viewId, [input.parentId, input.entityId], [input.relationshipId]),
  ];
}

/** Task-only compatibility wrapper over {@link planningAttachOperations}. */
export function planningAttachTaskOperations(
  document: ModelDocument,
  profile: Profile,
  input: { taskId: string; parentId: string; relationshipId: string; viewId?: string },
): Operation[] {
  if (node(document, profile, input.taskId).kind !== "task")
    fail(
      "Use an existing queued task from the tasks subsystem. Planning does not create a duplicate task.",
      input.taskId,
    );
  return planningAttachOperations(document, profile, {
    entityId: input.taskId,
    parentId: input.parentId,
    relationshipId: input.relationshipId,
    ...(input.viewId !== undefined ? { viewId: input.viewId } : {}),
  });
}
export function planningSetScheduleOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    taskId: string;
    scopeId?: string;
    relationshipId?: string;
    startDate: string | null;
    finishDate: string | null;
    viewId?: string;
  },
): Operation[] {
  if (node(document, profile, input.taskId).kind !== "task")
    fail("Only canonical queued tasks have editable planned date windows.", input.taskId);
  if (
    (input.startDate === null) !== (input.finishDate === null) ||
    (input.startDate !== null &&
      (!isPlanningDate(input.startDate) ||
        !isPlanningDate(input.finishDate) ||
        input.startDate > input.finishDate))
  )
    fail(
      "Set both ordered YYYY-MM-DD dates or clear both to leave the task unscheduled.",
      input.taskId,
    );
  const type = edgeType(profile, "schedules"),
    existing = Object.values(document.relationships).find(
      (edge) => edge.type === type && edge.targetId === input.taskId,
    );
  if (existing) {
    if (
      (existing.properties.startDate ?? null) === input.startDate &&
      (existing.properties.finishDate ?? null) === input.finishDate
    )
      return [];
    return [
      {
        kind: "updateRelationship",
        relationshipId: existing.id,
        ...(input.startDate === null
          ? { unsetProperties: ["startDate", "finishDate"] }
          : { properties: { startDate: input.startDate, finishDate: input.finishDate } }),
      },
      ...include(input.viewId, [existing.sourceId, input.taskId], [existing.id]),
    ];
  }
  if (input.startDate === null) return [];
  if (
    !input.scopeId ||
    node(document, profile, input.scopeId).kind !== "scope" ||
    !input.relationshipId
  )
    fail("The first schedule requires its owning scopeId and relationshipId.");
  requireUnused(document, input.relationshipId);
  if (
    !buildPlanningModel(document, profile, { scopeId: input.scopeId }).rows.some(
      (row) => row.id === input.taskId,
    )
  )
    fail(
      "Include the task in its planning scope before scheduling it.",
      input.taskId,
      input.scopeId,
    );
  return [
    {
      kind: "createRelationship",
      relationship: {
        id: input.relationshipId,
        type,
        sourceId: input.scopeId,
        targetId: input.taskId,
        properties: { startDate: input.startDate, finishDate: input.finishDate },
      },
    },
    ...include(input.viewId, [input.scopeId, input.taskId], [input.relationshipId]),
  ];
}
export function planningUpdateNodeOperations(
  document: ModelDocument,
  profile: Profile,
  input: { nodeId: string; label?: string; properties?: Properties; unsetProperties?: string[] },
): Operation[] {
  const { entity, kind } = node(document, profile, input.nodeId);
  if (kind === "task")
    fail(
      "Edit task metadata and lifecycle through tasks_update or the native task editor; use set_schedule for planned dates.",
      input.nodeId,
    );
  const nativeSourceType = entity.properties.sourceType;
  if (
    typeof nativeSourceType === "string" &&
    planningNativeKindForSourceType(nativeSourceType) === kind
  )
    fail(
      `Edit native ${nativeSourceType} records through the ${nativeSourceType}_create/${nativeSourceType}_get/${nativeSourceType}_update source tools or the source editor; planning graph edits cannot rewrite source fields.`,
      input.nodeId,
    );
  const properties = Object.fromEntries(
    Object.entries(input.properties ?? {}).filter(
      ([key, value]) => entity.properties[key] !== value,
    ),
  );
  const unsetProperties = (input.unsetProperties ?? []).filter((key) =>
    Object.hasOwn(entity.properties, key),
  );
  const label = input.label !== undefined && input.label !== entity.label ? input.label : undefined;
  if (label === undefined && !Object.keys(properties).length && !unsetProperties.length) return [];
  return [
    {
      kind: "updateEntity",
      entityId: input.nodeId,
      ...(label === undefined ? {} : { label }),
      ...(Object.keys(properties).length ? { properties } : {}),
      ...(unsetProperties.length ? { unsetProperties } : {}),
    },
  ];
}
/**
 * Informational relations remain diagram edges. Precedes/requires are native
 * relations now: use {@link planningDependencyWrite} /
 * {@link planningGateDecisionWrite} and the planning relations endpoint.
 */
export function planningLinkOperations(
  document: ModelDocument,
  profile: Profile,
  input: {
    id: string;
    kind: "relates";
    sourceId: string;
    targetId: string;
    viewId?: string;
  },
): Operation[] {
  node(document, profile, input.sourceId);
  node(document, profile, input.targetId);
  requireUnused(document, input.id);
  return [
    {
      kind: "createRelationship",
      relationship: {
        id: input.id,
        type: edgeType(profile, input.kind),
        sourceId: input.sourceId,
        targetId: input.targetId,
        properties: {},
      },
    },
    ...include(input.viewId, [input.sourceId, input.targetId], [input.id]),
  ];
}

/**
 * A native relations write descriptor, transported by the host to the planning relations endpoint.
 * `expectedChecksum` is the source checksum displayed when the write was built — for canvas
 * dialogs, the snapshot captured when the dialog opened. The host must send it verbatim and
 * never substitute the current snapshot's checksum, or a stale replace-set would silently
 * overwrite a concurrent edit.
 */
export interface PlanningRelationsWrite {
  readonly sourceType: string;
  readonly sourceId: string;
  readonly expectedChecksum: string;
  readonly dependencies?: readonly PlanningNativeDependency[];
  readonly readinessInputs?: readonly PlanningReadinessInput[];
}

function nativeSource(document: ModelDocument, profile: Profile, entityId: string) {
  const resolved = node(document, profile, entityId);
  const sourceType = resolved.entity.properties.sourceType,
    sourceId = resolved.entity.properties.sourceId;
  if (typeof sourceType !== "string" || typeof sourceId !== "string" || !sourceId)
    fail(
      "Native planning relations need a filesystem-backed source. Legacy diagram objects have no native relations to write.",
      entityId,
    );
  return { ...resolved, sourceType, sourceId };
}

/** The checksum displayed for the write's own source in the supplied document. */
function displayedSourceChecksum(entityId: string, entity: { readonly properties: Properties }) {
  const checksum = entity.properties.sourceChecksum;
  if (typeof checksum !== "string" || !checksum)
    fail(
      "Native planning relations need the displayed source checksum of this source. Refresh the model and reopen the editor before editing its relations.",
      entityId,
    );
  return checksum;
}

const dependencyKinds = new Set(["task", "milestone", "syncpoint"]);

/**
 * Describe the replace-set dependencies write that adds, removes or retimes
 * one native dependency. Storage direction: the entry lives on the dependent
 * (successor) and names its predecessor as target — the inverse of the
 * synthesized planning link direction.
 */
export function planningDependencyWrite(
  document: ModelDocument,
  profile: Profile,
  input: {
    dependentEntityId: string;
    predecessorEntityId: string;
    dependency?: DependencyType;
    previousDependency?: DependencyType;
    lagDays?: number;
    action: "add" | "remove" | "update";
  },
): PlanningRelationsWrite {
  const dependent = nativeSource(document, profile, input.dependentEntityId);
  const predecessor = nativeSource(document, profile, input.predecessorEntityId);
  if (!dependencyKinds.has(dependent.kind) || !dependencyKinds.has(predecessor.kind))
    fail(
      "A dependency links an explicit task, milestone or synchronization point rather than a summary.",
      input.dependentEntityId,
      input.predecessorEntityId,
    );
  if (dependent.entity.id === predecessor.entity.id)
    fail("A planning dependency must use distinct objects.", input.dependentEntityId);
  const type: DependencyType = input.dependency ?? "FS";
  const previousType: DependencyType = input.previousDependency ?? type;
  const matches = (entry: PlanningNativeDependency, entryType: string) =>
    entry.targetType === predecessor.sourceType &&
    entry.targetId.toLowerCase() === predecessor.sourceId.toLowerCase() &&
    entry.type === entryType;
  const current = planningNativeDependenciesOf(dependent.entity).map((entry) => ({
    targetType: entry.targetType,
    targetId: entry.targetId.toLowerCase(),
    type: entry.type,
    lagDays: entry.lagDays,
  }));
  let next: PlanningNativeDependency[];
  if (input.action === "remove") {
    next = current.filter((entry) => !matches(entry, previousType));
  } else {
    const replacement: PlanningNativeDependency = {
      targetType: predecessor.sourceType,
      targetId: predecessor.sourceId.toLowerCase(),
      type,
      lagDays: input.lagDays ?? 0,
    };
    next = current.filter((entry) => !matches(entry, previousType));
    const existing = next.findIndex((entry) => matches(entry, type));
    if (existing >= 0) next[existing] = replacement;
    else next.push(replacement);
  }
  return {
    sourceType: dependent.sourceType,
    sourceId: dependent.sourceId,
    expectedChecksum: displayedSourceChecksum(input.dependentEntityId, dependent.entity),
    dependencies: next,
  };
}

/**
 * Describe the replace-set readinessInputs write that adds or re-decides one
 * syncpoint input. Pins are computed server-side at write time; this helper
 * never fabricates one. Untouched inputs are carried verbatim so their
 * stored pins (and staleness) survive the replace-set write.
 */
export function planningGateDecisionWrite(
  document: ModelDocument,
  profile: Profile,
  input: {
    syncpointEntityId: string;
    targetEntityId: string;
    decision: GateDecision;
    evidence?: string;
    required?: boolean;
  },
): PlanningRelationsWrite {
  const syncpoint = nativeSource(document, profile, input.syncpointEntityId);
  const target = nativeSource(document, profile, input.targetEntityId);
  if (syncpoint.kind !== "syncpoint")
    fail("Readiness decisions belong to a synchronization point.", input.syncpointEntityId);
  if (target.kind !== "task" && target.kind !== "milestone")
    fail(
      "A synchronization point takes distinct task or milestone readiness inputs.",
      input.targetEntityId,
    );
  if (input.decision !== "pending" && !input.evidence?.trim())
    fail(
      "Accepted and rejected inputs require an evidence or reason note.",
      input.syncpointEntityId,
      input.targetEntityId,
    );
  const targetType = target.sourceType,
    targetId = target.sourceId.toLowerCase();
  const current = planningReadinessInputsOf(syncpoint.entity);
  const existing = current.find(
    (entry) => entry.targetType === targetType && entry.targetId.toLowerCase() === targetId,
  );
  const replacement: PlanningReadinessInput =
    input.decision === "pending"
      ? {
          targetType,
          targetId,
          required: existing?.required ?? input.required ?? true,
          decision: "pending",
        }
      : {
          targetType,
          targetId,
          required: existing?.required ?? input.required ?? true,
          decision: input.decision,
          evidence: input.evidence!.trim(),
        };
  const next = current.map((entry) =>
    entry.targetType === targetType && entry.targetId.toLowerCase() === targetId
      ? replacement
      : entry,
  );
  if (!existing) next.push(replacement);
  return {
    sourceType: syncpoint.sourceType,
    sourceId: syncpoint.sourceId,
    expectedChecksum: displayedSourceChecksum(input.syncpointEntityId, syncpoint.entity),
    readinessInputs: next,
  };
}

/** Describe the replace-set write removing one readiness input from a syncpoint. */
export function planningGateInputRemovalWrite(
  document: ModelDocument,
  profile: Profile,
  input: { syncpointEntityId: string; targetEntityId: string },
): PlanningRelationsWrite {
  const syncpoint = nativeSource(document, profile, input.syncpointEntityId);
  const target = nativeSource(document, profile, input.targetEntityId);
  if (syncpoint.kind !== "syncpoint")
    fail("Readiness inputs belong to a synchronization point.", input.syncpointEntityId);
  const targetId = target.sourceId.toLowerCase();
  return {
    sourceType: syncpoint.sourceType,
    sourceId: syncpoint.sourceId,
    expectedChecksum: displayedSourceChecksum(input.syncpointEntityId, syncpoint.entity),
    readinessInputs: planningReadinessInputsOf(syncpoint.entity).filter(
      (entry) =>
        !(entry.targetType === target.sourceType && entry.targetId.toLowerCase() === targetId),
    ),
  };
}

export function planningReparentOperations(
  document: ModelDocument,
  profile: Profile,
  input: { nodeId: string; parentId: string; relationshipId: string; viewId?: string },
): Operation[] {
  const kind = node(document, profile, input.nodeId).kind;
  if (kind === "scope") fail("A scope cannot be reparented.", input.nodeId);
  parent(document, profile, input.parentId);
  const targetScope = scopeFor(document, profile, input.parentId);
  // Phases have one parent globally; shared leaf memberships are scoped instead.
  const existing = hierarchy(document, profile).find(
    (edge) =>
      edge.targetId === input.nodeId &&
      (kind === "phase" ||
        !targetScope ||
        scopeFor(document, profile, edge.sourceId) === targetScope),
  );
  if (!existing)
    return [
      containment(document, profile, {
        parentId: input.parentId,
        id: input.nodeId,
        relationshipId: input.relationshipId,
      }),
      ...include(input.viewId, [input.parentId, input.nodeId], [input.relationshipId]),
    ];
  if (existing.sourceId === input.parentId) return [];
  const order =
    Math.max(
      -1,
      ...hierarchy(document, profile)
        .filter((edge) => edge.sourceId === input.parentId)
        .map((edge) => Number(edge.properties.order ?? 0)),
    ) + 1;
  return [
    {
      kind: "updateRelationship",
      relationshipId: existing.id,
      sourceId: input.parentId,
      properties: { order },
    },
    ...include(input.viewId, [input.parentId, input.nodeId], [existing.id]),
  ];
}
export function planningRemoveFromScopeOperations(
  document: ModelDocument,
  profile: Profile,
  input: { relationshipId: string },
): Operation[] {
  const edge = document.relationships[input.relationshipId];
  if (!edge || edge.type !== edgeType(profile, "contains"))
    fail("Select a planning grouping edge to remove.", input.relationshipId);
  return [{ kind: "deleteRelationship", relationshipId: edge.id }];
}
export function planningIncludeScopeOperations(
  document: ModelDocument,
  profile: Profile,
  input: { scopeId: string; viewId: string },
): Operation[] {
  if (node(document, profile, input.scopeId).kind !== "scope")
    fail("Select a planning scope.", input.scopeId);
  const model = buildPlanningModel(document, profile, input);
  const ids = model.rows.map((row) => row.id),
    included = new Set(ids);
  return include(
    input.viewId,
    ids,
    model.links
      .filter((edge) => included.has(edge.sourceId) && included.has(edge.targetId))
      .map((edge) => edge.id),
  );
}

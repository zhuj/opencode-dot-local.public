import { type DependencyType, type GateDecision, type PlanningNativeDependency, type PlanningNodeKind, type PlanningReadinessInput } from "../subsystems/progress/planning/model.ts";
import { type ModelDocument, type Operation, type Profile, type Properties } from "./contracts.js";
/**
 * View-only half of scope creation: a new Gantt view including an existing
 * scope entity. Used after a native planning_scope source is written, where
 * the entity already exists in the accepted snapshot.
 */
export declare function planningCreateScopeViewOperations(document: ModelDocument, profile: Profile, input: {
    scopeId: string;
    viewId: string;
    viewName?: string;
}): Operation[];
export declare function planningCreateOperations(document: ModelDocument, profile: Profile, input: {
    scopeId: string;
    label: string;
    viewId: string;
    viewName?: string;
    properties?: Properties;
}): Operation[];
export declare function planningAddNodeOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    kind: PlanningNodeKind;
    label: string;
    parentId?: string;
    relationshipId?: string;
    properties?: Properties;
    viewId?: string;
}): Operation[];
/**
 * Attach any existing planning entity (canonical task, legacy planning node
 * or native planning source) under a scope or phase. Identity and source
 * fields stay authoritative in their owning subsystem; no copy is created.
 */
export declare function planningAttachOperations(document: ModelDocument, profile: Profile, input: {
    entityId: string;
    parentId: string;
    relationshipId: string;
    viewId?: string;
}): Operation[];
/** Task-only compatibility wrapper over {@link planningAttachOperations}. */
export declare function planningAttachTaskOperations(document: ModelDocument, profile: Profile, input: {
    taskId: string;
    parentId: string;
    relationshipId: string;
    viewId?: string;
}): Operation[];
export declare function planningSetScheduleOperations(document: ModelDocument, profile: Profile, input: {
    taskId: string;
    scopeId?: string;
    relationshipId?: string;
    startDate: string | null;
    finishDate: string | null;
    viewId?: string;
}): Operation[];
export declare function planningUpdateNodeOperations(document: ModelDocument, profile: Profile, input: {
    nodeId: string;
    label?: string;
    properties?: Properties;
    unsetProperties?: string[];
}): Operation[];
/**
 * Informational relations remain diagram edges. Precedes/requires are native
 * relations now: use {@link planningDependencyWrite} /
 * {@link planningGateDecisionWrite} and the planning relations endpoint.
 */
export declare function planningLinkOperations(document: ModelDocument, profile: Profile, input: {
    id: string;
    kind: "relates";
    sourceId: string;
    targetId: string;
    viewId?: string;
}): Operation[];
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
/**
 * Describe the replace-set dependencies write that adds, removes or retimes
 * one native dependency. Storage direction: the entry lives on the dependent
 * (successor) and names its predecessor as target — the inverse of the
 * synthesized planning link direction.
 */
export declare function planningDependencyWrite(document: ModelDocument, profile: Profile, input: {
    dependentEntityId: string;
    predecessorEntityId: string;
    dependency?: DependencyType;
    previousDependency?: DependencyType;
    lagDays?: number;
    action: "add" | "remove" | "update";
}): PlanningRelationsWrite;
/**
 * Describe the replace-set readinessInputs write that adds or re-decides one
 * syncpoint input. Pins are computed server-side at write time; this helper
 * never fabricates one. Untouched inputs are carried verbatim so their
 * stored pins (and staleness) survive the replace-set write.
 */
export declare function planningGateDecisionWrite(document: ModelDocument, profile: Profile, input: {
    syncpointEntityId: string;
    targetEntityId: string;
    decision: GateDecision;
    evidence?: string;
    required?: boolean;
}): PlanningRelationsWrite;
/** Describe the replace-set write removing one readiness input from a syncpoint. */
export declare function planningGateInputRemovalWrite(document: ModelDocument, profile: Profile, input: {
    syncpointEntityId: string;
    targetEntityId: string;
}): PlanningRelationsWrite;
export declare function planningReparentOperations(document: ModelDocument, profile: Profile, input: {
    nodeId: string;
    parentId: string;
    relationshipId: string;
    viewId?: string;
}): Operation[];
export declare function planningRemoveFromScopeOperations(document: ModelDocument, profile: Profile, input: {
    relationshipId: string;
}): Operation[];
export declare function planningIncludeScopeOperations(document: ModelDocument, profile: Profile, input: {
    scopeId: string;
    viewId: string;
}): Operation[];

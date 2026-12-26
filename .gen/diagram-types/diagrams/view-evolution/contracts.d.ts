import type { DiagramView, EdgeOccurrence, ModelSnapshot, NodeLayoutHint, NodeOccurrence, Operation, ViewSource } from "../contracts.js";
export type ViewUpdatePolicy = "legacy-on-open" | "manual" | "review" | "automatic";
export type ViewPlacementPolicy = "place-new" | "review-affected" | "review-full";
export interface ViewRecipeProvenance {
    id: string;
    version: number;
    parameters: Record<string, string | number | boolean | string[] | null>;
    nodeTypeIds: string[];
    edgeTypeIds: string[];
    /** Exact executable expression at creation; editing it makes recipe provenance detached. */
    queryDigest?: string;
}
export interface OccurrenceSupport {
    manual: boolean;
    sourceIds: string[];
    requiredByManualEdgeIds: string[];
}
export interface ViewSourceResult {
    sourceId: string;
    entityIds: string[];
    relationshipIds: string[];
    contextEntityIds?: string[];
}
export interface ViewMembershipDecision {
    keepEntityIds?: string[];
    keepRelationshipIds?: string[];
    excludeEntityIds?: string[];
    excludeRelationshipIds?: string[];
    unexcludeEntityIds?: string[];
    unexcludeRelationshipIds?: string[];
    /** Explicit consequence choice: remove the manual edge placements, never their model relationships. */
    removeIncidentManualEdges?: boolean;
}
export interface RetiredNodePlacement {
    occurrence: NodeOccurrence;
    hint?: NodeLayoutHint;
    type: string;
    reason: "unmatched" | "excluded";
}
export interface RetiredEdgePlacement {
    occurrence: EdgeOccurrence;
    type: string;
    reason: "unmatched" | "excluded";
}
export interface ViewGenerationState {
    version: 1;
    policy: ViewUpdatePolicy;
    paused?: boolean;
    placement: ViewPlacementPolicy;
    overrides: {
        excludedEntityIds: string[];
        excludedRelationshipIds: string[];
    };
    support: {
        nodes: Record<string, OccurrenceSupport>;
        edges: Record<string, OccurrenceSupport>;
    };
    lastResult: ViewSourceResult[];
    retired: {
        nodes: RetiredNodePlacement[];
        edges: RetiredEdgePlacement[];
    };
    /** Last accepted content fingerprints; disposable successful checks do not create writes. */
    fingerprints?: {
        semantic: string;
        profile: string;
        generation: string;
        membership: string;
    };
    /** Detached definitions retained when converting the current contents to manual selection. */
    templates?: ViewSource[];
}
export interface ViewReconciliationRequest {
    viewIds: string[];
    expectedRevision?: number;
    expectedChecksum?: string;
    mode?: "sync" | "add-only";
    placement?: "place-new" | "preserve" | "arrange-affected" | "rebuild";
    decisions?: Record<string, ViewMembershipDecision>;
    sources?: Record<string, ViewSource[]>;
}
export interface ViewReconciliationApplyRequest {
    planId: string;
    requestId: string;
    viewIds?: string[];
}
export interface ViewReconciliationReason {
    code: "source-match" | "endpoint-context" | "manual" | "manual-edge-endpoint" | "excluded" | "unmatched" | "unavailable" | "type-hidden" | "restored" | "opaque-query";
    message: string;
    sourceId?: string;
    sourceName?: string;
    relatedIds?: string[];
}
export interface ViewReconciliationDifference {
    kind: "node" | "edge";
    action: "add" | "remove" | "retain" | "support" | "exclude" | "hidden" | "retarget" | "move";
    objectId: string;
    occurrenceId?: string;
    label: string;
    reasons: ViewReconciliationReason[];
    canKeep: boolean;
    canExclude: boolean;
}
export interface ViewReconciliationCounts {
    addedNodes: number;
    addedEdges: number;
    removedNodes: number;
    removedEdges: number;
    retainedNodes: number;
    retainedEdges: number;
    intentChanges: number;
    movedNodes: number;
    changedRoutes: number;
    totalDisplacement: number;
    maxDisplacement: number;
}
export interface PlannedViewReconciliation {
    viewId: string;
    status: "ready" | "blocked";
    before: DiagramView;
    after?: DiagramView;
    differences: ViewReconciliationDifference[];
    counts: ViewReconciliationCounts;
    warnings: string[];
    operations: Operation[];
    error?: {
        code: string;
        message: string;
    };
}
export interface ViewReconciliationPlan {
    id: string;
    modelId: string;
    expiresAt: string;
    complete: boolean;
    guards: {
        revision: number;
        checksum: string;
        profileDigest: string;
        semanticDigest: string;
        viewDigests: Record<string, string>;
    };
    views: PlannedViewReconciliation[];
    operations: Operation[];
}
export interface ViewReconciliationReceipt {
    id: string;
    requestId: string;
    planId: string;
    modelId: string;
    viewIds: string[];
    payloadHash: string;
    changed: boolean;
    recordedAt: string;
    before: ModelSnapshot;
    after: ModelSnapshot;
    inverse: Operation[];
    automatic?: boolean;
    persistence?: "durable" | "pending" | "memory";
    revertedReceiptId?: string;
}
export interface ViewReconciliationApplied {
    snapshot: ModelSnapshot;
    receipt: ViewReconciliationReceipt;
    replayed: boolean;
}
export interface ViewReconciliationActivity {
    id: string;
    requestId: string;
    planId: string;
    viewIds: string[];
    recordedAt: string;
    baseRevision: number;
    revision: number;
    changed: boolean;
    automatic: boolean;
    outcome?: "committed" | "pending";
}
export interface ViewEvolutionStatus {
    viewId: string;
    policy: ViewUpdatePolicy;
    paused: boolean;
    status: "manual" | "paused" | "current" | "unchecked" | "updates" | "blocked";
    message?: string;
    checkedAt?: string;
    planId?: string;
    sourceCount: number;
    manualCount: number;
    generatedCount: number;
    excludedCount: number;
}

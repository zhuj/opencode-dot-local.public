import type { Properties } from "../base/notation.ts";
import type { EstimationNodeKind, EstimationTypeIdentity } from "./vocabulary.ts";
/** Structural contracts keep the subsystem independent of storage and diagram rendering. */
export interface EstimationEntity {
    id: string;
    type: string;
    label: string;
    properties: Properties;
}
export interface EstimationRelationship {
    id: string;
    type: string;
    sourceId: string;
    targetId: string;
    label?: string;
    properties: Properties;
}
export interface EstimationDocument {
    id: string;
    name: string;
    revision: number;
    entities: Record<string, EstimationEntity>;
    relationships: Record<string, EstimationRelationship>;
}
export interface EstimationProfile {
    id: string;
    nodeTypes: readonly EstimationTypeIdentity[];
    edgeTypes: readonly EstimationTypeIdentity[];
}
export interface EstimationScope {
    rootId?: string;
}
export interface EstimationDiagnostic {
    code: string;
    severity: "error" | "warning" | "info";
    message: string;
    elementIds: string[];
}
export interface ThreePointEstimate {
    optimistic: number;
    mostLikely: number;
    pessimistic: number;
}
export interface EstimationTotals extends ThreePointEstimate {
    weighted: number;
}
export interface EstimationTreeNode extends EstimationEntity {
    kind: EstimationNodeKind;
    parentId: string | null;
    parentRelationshipId: string | null;
    childIds: string[];
    depth: number;
    pathIds: string[];
    pathLabels: string[];
    order: number;
    side: "auto" | "left" | "right";
}
export interface EstimationTree {
    roots: string[];
    nodes: EstimationTreeNode[];
    hierarchy: EstimationRelationship[];
    crossLinks: EstimationRelationship[];
    boundaryHierarchy: EstimationRelationship[];
    externalNodes: EstimationEntity[];
    diagnostics: EstimationDiagnostic[];
    valid: boolean;
}
export interface EstimationRollup {
    nodeId: string;
    unit: "SP";
    status: "complete" | "partial" | "unestimated" | "empty" | "invalid";
    complete: boolean;
    estimateCount: number;
    estimatedCount: number;
    unestimatedCount: number;
    unallocatedTaskCount: number;
    unallocatedRoleCount: number;
    /** A known subtotal is deliberately distinct from a complete estimate. */
    knownSubtotal: EstimationTotals | null;
    total: EstimationTotals | null;
}
export interface EstimationCalculation {
    unit: "SP";
    formula: "(optimistic + 4 * mostLikely + pessimistic) / 6";
    roots: string[];
    summary: EstimationRollup;
    rollups: Record<string, EstimationRollup>;
    unestimatedTaskIds: string[];
    unestimatedRoleIds: string[];
    diagnostics: EstimationDiagnostic[];
    valid: boolean;
}

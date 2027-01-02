import type { Properties } from "../contracts.js";
import type { EquivalentMergeGroup, ObjectMergeGuard, ObjectMergePlan } from "../object-merge/contracts.js";
export type ObjectConversionMode = "equivalent-concept" | "in-place" | "related";
export interface ObjectConversionNodeOverride {
    label?: string;
    properties?: Properties;
}
export interface ObjectConversionRelationshipMapping {
    typeId: string;
    properties?: Properties;
    sourcePortId?: string | null;
    targetPortId?: string | null;
}
export interface ObjectConversionRequest extends ObjectMergeGuard {
    mode: ObjectConversionMode;
    entityIds: string[];
    /** Required for specialization; equivalent-concept resolves the universal concept type. */
    targetTypeId?: string;
    nodeOverrides?: Record<string, ObjectConversionNodeOverride>;
    relationshipMappings?: Record<string, ObjectConversionRelationshipMapping>;
    /** Related copies include incident links by default; equivalent concepts default to equivalence only. */
    includeRelationships?: boolean;
    /** Limit new placements to this view; omitted means all compatible saved source appearances. */
    viewId?: string;
}
export interface ObjectConversionNodeChange {
    sourceId: string;
    targetId: string;
    fromTypeId: string;
    toTypeId: string;
    action: "create" | "update";
    label: string;
}
export interface ObjectConversionRelationshipChange {
    sourceRelationshipId?: string;
    targetRelationshipId: string;
    fromTypeId?: string;
    toTypeId: string;
    sourceId: string;
    targetId: string;
    action: "create" | "update";
    equivalence?: boolean;
    candidateTypeIds?: string[];
    requiresMapping?: boolean;
}
export interface ObjectConversionViewImpact {
    viewId: string;
    name: string;
    viewTypeId: string;
    nodeOccurrenceIds: string[];
    edgeOccurrenceIds: string[];
    excludedEntityIds: string[];
    excludedRelationshipIds: string[];
    messages: string[];
    blocked: boolean;
}
export interface ObjectConversionPlan extends ObjectMergePlan {
    kind: "conversion";
    mode: ObjectConversionMode;
    targetTypeId: string;
    nodeChanges: ObjectConversionNodeChange[];
    relationshipChanges: ObjectConversionRelationshipChange[];
    affectedViews: ObjectConversionViewImpact[];
    resultingEntityIds: string[];
    mergeGroups: EquivalentMergeGroup[];
}

import type { DiagramConversionPlan, DiagramKeptEdgeRepoint, ResolvedDiagramSource } from "./convert-diagram-types.ts";
import type { PlanningDocument } from "./planning/model.ts";
export interface DiagramDeletionPlanParts {
    readonly keptEdges: DiagramKeptEdgeRepoint[];
    readonly deletedRelationshipIds: string[];
    readonly entityPreimages: Record<string, string>;
    readonly relationshipPreimages: Record<string, string>;
    readonly convertedEdges: {
        relationshipId: string;
        edgeKind: string;
        dependentSource: {
            sourceType: string;
            sourceId: string;
        };
        predecessorSource: {
            sourceType: string;
            sourceId: string;
        };
        dependencyType: string;
        lagDays: number;
    }[];
    readonly entityReplacements: {
        entityId: string;
        sourceType: string;
        sourceId: string;
    }[];
}
/**
 * Deletion payload construction (R4-W2 seam): kept-edge repoints,
 * deleted relationship ids, content preimages, converted-edge and
 * replacement-entity mappings for the host deletion callback.
 */
export declare function buildDiagramDeletionPlan(args: {
    readonly plan: DiagramConversionPlan;
    readonly document: PlanningDocument;
    readonly results: readonly {
        readonly id: string;
        readonly state: string;
    }[];
    readonly removedEntityIds: readonly string[];
    readonly removedRelationshipIds: readonly string[];
    readonly resolveSource: (entityId: string) => ResolvedDiagramSource | undefined;
}): DiagramDeletionPlanParts;

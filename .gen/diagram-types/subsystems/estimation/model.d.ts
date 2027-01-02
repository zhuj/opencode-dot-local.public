import type { EstimationCalculation, EstimationDiagnostic, EstimationDocument, EstimationEntity, EstimationProfile, EstimationRelationship, EstimationRollup, EstimationScope, EstimationTree, ThreePointEstimate } from "./contracts.ts";
import { type EstimationEdgeKind, type EstimationNodeKind } from "./vocabulary.ts";
export type * from "./contracts.ts";
export { estimationKind, estimationRelationshipKind } from "./vocabulary.ts";
export declare function estimationNodeType(profile: EstimationProfile, kind: EstimationNodeKind): string | undefined;
export declare function estimationEdgeType(profile: EstimationProfile, kind: EstimationEdgeKind): string | undefined;
/** Missing triples stay missing. Partial, nonnumeric, unordered, or negative triples are invalid. */
export declare function readThreePointEstimate(entity: EstimationEntity): ThreePointEstimate | null;
export declare function weightedEstimate(points: ThreePointEstimate): number;
/** Called by the shared graph validator, including ordinary graph and MCP writes. */
export declare function validateEstimation(document: Pick<EstimationDocument, "entities" | "relationships">, profile: EstimationProfile): EstimationDiagnostic[];
/** Stable semantic projection. View filtering, folding, and canvas coordinates are intentionally absent. */
export declare function buildEstimationTree(document: EstimationDocument, profile: EstimationProfile, scope?: EstimationScope): EstimationTree;
export declare function calculateEstimation(document: EstimationDocument, profile: EstimationProfile, scope?: EstimationScope): EstimationCalculation;
/** Reuse a complete semantic projection; display folding and view filtering must not remove work. */
export declare function calculateEstimationTree(tree: EstimationTree, summaryId: string): EstimationCalculation;
export declare function buildEstimationExport(snapshot: {
    document: EstimationDocument;
    checksum: string;
}, profile: EstimationProfile, scope?: EstimationScope): {
    schema: string;
    schemaVersion: number;
    unit: string;
    model: {
        id: string;
        name: string;
        revision: number;
        checksum: string;
    };
    scope: {
        rootIds: string[];
        requestedRootId: string | null;
    };
    policy: {
        hierarchyRelationship: string;
        aggregation: string;
        formula: "(optimistic + 4 * mostLikely + pessimistic) / 6";
        unknown: string;
        partialTotals: string;
        crossLinksContribute: boolean;
        conversionToTime: null;
        correctionFactor: number;
    };
    valid: boolean;
    diagnostics: EstimationDiagnostic[];
    nodes: EstimationEntity[];
    edges: EstimationRelationship[];
    externalNodes: EstimationEntity[];
    boundaryEdgeIds: string[];
    hierarchy: {
        id: string;
        parentId: string | null;
        parentRelationshipId: string | null;
        childIds: string[];
        order: number;
        depth: number;
        pathIds: string[];
        pathLabels: string[];
        side: "auto" | "left" | "right";
    }[];
    calculation: EstimationCalculation;
    rows: {
        id: string;
        type: string;
        kind: "category" | "estimate" | "note" | "role" | "root" | "section" | "task";
        label: string;
        isContribution: boolean;
        parentId: string | null;
        parentRelationshipId: string | null;
        depth: number;
        order: number;
        pathIds: string[];
        pathLabels: string[];
        path: string;
        roleId: string | null;
        role: string | null;
        categoryId: string | null;
        category: string | null;
        taskId: string | null;
        task: string | null;
        sectionId: string | null;
        section: string | null;
        rootId: string | null;
        root: string | null;
        unit: string;
        optimistic: number | null;
        mostLikely: number | null;
        pessimistic: number | null;
        weighted: number | null;
        status: "complete" | "empty" | "invalid" | "partial" | "unestimated";
        rollup: EstimationRollup;
        description: string;
    }[];
};
export type EstimationExport = ReturnType<typeof buildEstimationExport>;

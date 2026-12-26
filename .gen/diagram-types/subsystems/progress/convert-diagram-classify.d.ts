import type { DiagramLegacyEdgeKind, DiagramLegacyNodeKind } from "./convert-diagram-types.ts";
import type { PlanningEntity, PlanningProfile, PlanningRelationship } from "./planning/model.ts";
/**
 * Classify a diagram entity as a convertible legacy node. Profile identity
 * wins; raw type-id segments are the fallback for stored documents whose
 * retired vocabulary profile no longer composes.
 */
export declare function classifyLegacyDiagramEntity(entity: PlanningEntity, profile?: PlanningProfile, primarySystemId?: string): DiagramLegacyNodeKind | undefined;
export declare function classifyLegacyDiagramEdge(relationship: PlanningRelationship, profile?: PlanningProfile, primarySystemId?: string): DiagramLegacyEdgeKind | undefined;
/** Primary system pin from a storage manifest config (modeler.profile is the primary pin). */
export declare function diagramPrimarySystemId(config: {
    readonly modeler: {
        readonly profile: {
            readonly id: string;
        };
        readonly systems?: readonly {
            readonly id: string;
        }[];
    };
}): string;
/** Content preimage shared by engine and deletion hosts for divergence checks. */
export declare function diagramArtifactPreimage(value: unknown): string;
/**
 * Full historical binding recorded by the old decide path:
 * metadata.planningDecision {decision, evidence, target:{...}} (the
 * example decide shape), with properties.pinnedTarget as the pin source
 * fallback. Transfer requires every recorded component to match.
 */
export interface LegacyDecisionBinding {
    readonly sourceId?: string;
    readonly sourceChecksum?: string;
    readonly decision?: string;
    readonly evidence?: string;
}
export declare function legacyPinOf(relationship: PlanningRelationship): LegacyDecisionBinding | undefined;
/** True only when the full recorded binding still matches at read time. */
export declare function decidedBindingMatches(pin: LegacyDecisionBinding | undefined, decision: string, evidence: string | undefined, sourceId: string, checksum: string | undefined): boolean;

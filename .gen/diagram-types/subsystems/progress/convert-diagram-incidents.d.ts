import type { DiagramConversionHost, DiagramConversionSourceRecord } from "./convert-diagram-types.ts";
export type IndexedDiagramSources = {
    readonly recordsByTypeId: Map<string, DiagramConversionSourceRecord & {
        readonly type: string;
        readonly id: string;
    }>;
    readonly stampIndex: Map<string, {
        readonly type: string;
        readonly id: string;
        readonly preimage?: string;
    }>;
};
export declare function indexDiagramSources(host: DiagramConversionHost): Promise<IndexedDiagramSources>;
import type { DiagramConversionCandidate, DiagramConversionInvalid, DiagramIncidentMapping, DiagramKeptEdge } from "./convert-diagram-types.ts";
import type { PlanningDocument } from "./planning/model.ts";
/**
 * Incident mapping: every relationship touching a node candidate is
 * classified converted/kept/unconvertible so apply can refuse deletions
 * that would silently drop an edge (C1). Kept "other" edges for
 * unclassified-but-harmless types are synthesized here.
 */
export declare function buildDiagramIncidentMappings(document: PlanningDocument, candidates: readonly DiagramConversionCandidate[], invalid: readonly DiagramConversionInvalid[], keptEdges: DiagramKeptEdge[]): DiagramIncidentMapping[];

import { type DiagramConversionHost, type DiagramConversionPlan } from "./convert-diagram-types.ts";
import type { PlanningDocument, PlanningProfile } from "./planning/model.ts";
/**
 * Preview legacy diagram artifacts against current native sources.
 * Deterministic order: nodes (document order), then edges. Already
 * native-backed entities are never node candidates; their edges still
 * convert. Candidates whose endpoints cannot resolve are reported invalid.
 */
export declare function previewDiagramConversions(host: DiagramConversionHost, document: PlanningDocument, profile: PlanningProfile | undefined, storageId: string, options?: {
    readonly primarySystemId?: string;
}): Promise<DiagramConversionPlan>;

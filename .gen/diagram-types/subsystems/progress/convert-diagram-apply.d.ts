import type { DiagramConversionApplyOptions, DiagramConversionApplyResult, DiagramConversionHost } from "./convert-diagram-types.ts";
import type { PlanningDocument, PlanningProfile } from "./planning/model.ts";
/**
 * Apply selected diagram conversions: create native sources (stamp-matched
 * on re-runs), write native relations through the Phase 3 endpoint shapes,
 * verify by read-back, and only then delete the diagram artifacts through
 * the host callback. A crash before deletion re-runs cleanly: stamps and
 * deterministic requestIds make every step idempotent.
 */
export declare function applyDiagramConversions(host: DiagramConversionHost, document: PlanningDocument, profile: PlanningProfile | undefined, storageId: string, select: readonly string[], options?: DiagramConversionApplyOptions): Promise<DiagramConversionApplyResult>;

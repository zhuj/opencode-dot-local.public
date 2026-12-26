import { type DiagramConversionApplyResult, type DiagramConversionCreatedSource, type DiagramConversionHost, type DiagramLegacyNodeKind, type DiagramNodeConversionCandidate, type ResolvedDiagramSource } from "./convert-diagram-types.ts";
import type { PlanningEntity } from "./planning/model.ts";
export declare function stampFor(storageId: string, entity: PlanningEntity, kind: DiagramLegacyNodeKind): Record<string, unknown>;
export declare function createConvertedNode(host: DiagramConversionHost, storageId: string, entity: PlanningEntity, candidate: DiagramNodeConversionCandidate): Promise<DiagramConversionCreatedSource>;
export declare function applyDiagramNodeCandidate(host: DiagramConversionHost, storageId: string, entity: PlanningEntity, candidate: DiagramNodeConversionCandidate, createdSources: Map<string, ResolvedDiagramSource>, createdSourceIds: string[], results: DiagramConversionApplyResult["results"][number][]): Promise<void>;

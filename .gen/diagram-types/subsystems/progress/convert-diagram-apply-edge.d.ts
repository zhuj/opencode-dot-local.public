import { type DiagramConversionApplyResult, type DiagramConversionHost, type DiagramEdgeConversionCandidate, type ResolvedDiagramSource } from "./convert-diagram-types.ts";
import type { PlanningDocument } from "./planning/model.ts";
export interface DiagramEdgeApplyContext {
    readonly host: DiagramConversionHost;
    readonly document: PlanningDocument;
    readonly candidate: DiagramEdgeConversionCandidate;
    readonly storageId: string;
    readonly resolveSource: (entityId: string) => ResolvedDiagramSource | undefined;
    readonly refusedNodeReasons: ReadonlyMap<string, string>;
    readonly updatedSourceIds: Set<string>;
    readonly removedRelationshipIds: string[];
    readonly results: DiagramConversionApplyResult["results"][number][];
}
export declare function applyDiagramEdgeCandidate(ctx: DiagramEdgeApplyContext): Promise<"applied" | "already-recorded">;

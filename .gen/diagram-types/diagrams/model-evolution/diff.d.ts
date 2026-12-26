import { type ModelDocument } from "../contracts.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import type { EvolutionDiff, MergeConflict, MergeResolution } from "./contracts.js";
export declare function diffDocuments(before: ModelDocument, after: ModelDocument, maxChanges?: number): EvolutionDiff;
/** Native records contain authoritative facts not all projected as scalar graph properties. */
export declare function diffNativeSources(document: ModelDocument, before: Record<string, SourceObject>, after: Record<string, SourceObject>, maxChanges?: number): EvolutionDiff;
export declare function combineDiffs(first: EvolutionDiff, second: EvolutionDiff, maxChanges?: number): EvolutionDiff;
export interface ThreeWayResult {
    document: ModelDocument;
    conflicts: MergeConflict[];
    unresolvedConflictIds: string[];
}
export declare function mergeDocuments(baseline: ModelDocument, current: ModelDocument, scenario: ModelDocument, resolutions?: Record<string, MergeResolution>, maxChanges?: number): ThreeWayResult;

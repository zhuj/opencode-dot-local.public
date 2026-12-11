import type { JsonValue, ModelDocument, ModelSnapshot, Profile, ViewProjection } from "../contracts.js";
export interface ObjectMergeCandidateGroup {
    typeId: string;
    label: string;
    memberIds: string[];
}
/** Repeated canvas placements represent one identity, not multiple merge candidates. */
export declare function selectedMergeObjectIds(view: Pick<ViewProjection, "nodes"> | undefined, keys: readonly string[]): string[];
/** Exact profile type IDs keep native and imported or similarly named vocabularies separate. */
export declare function objectMergeCandidateGroups(document: ModelDocument, profile: Profile, memberIds: readonly string[]): ObjectMergeCandidateGroup[];
export declare function mergeGroupProblem(document: ModelDocument, memberIds: readonly string[], survivorId: string): string | undefined;
export interface ObjectMergePreviewTicket {
    sequence: number;
    base: ModelSnapshot;
    digest: string;
}
/** Fence late previews and optimistic edits even before a new confirmed checksum arrives. */
export declare class ObjectMergePreviewFence {
    private sequence;
    invalidate(): void;
    begin(base: ModelSnapshot): ObjectMergePreviewTicket;
    current(ticket: ObjectMergePreviewTicket, snapshot: ModelSnapshot | undefined): boolean;
}
export declare function parseMergeCustomValue(value: string, format: "text" | "json"): JsonValue;

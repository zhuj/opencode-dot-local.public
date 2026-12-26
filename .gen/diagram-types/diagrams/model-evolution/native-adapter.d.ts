import { type ModelDocument, type Profile } from "../contracts.js";
import type { SourceObject, StorageBackend } from "../dot-local/storage-contracts.js";
import { type NativePatchIntent, type PreparedNativePatch } from "./contracts.js";
export declare function prepareNativePatches(document: ModelDocument, profile: Profile, intents: NativePatchIntent[], sources: Record<string, SourceObject>, schemas: Record<string, Record<string, unknown>>, backend?: StorageBackend): Promise<PreparedNativePatch[]>;
/** Project only the explicit changed fields. No traversal into uncaptured live records. */
export declare function projectNativePatches(document: ModelDocument, profile: Profile, patches: PreparedNativePatch[], sources: Record<string, SourceObject>): {
    document: ModelDocument;
    sources: Record<string, SourceObject>;
};
export declare function nativeIntentFromRecords(entityId: string, before: SourceObject, after: SourceObject): NativePatchIntent;

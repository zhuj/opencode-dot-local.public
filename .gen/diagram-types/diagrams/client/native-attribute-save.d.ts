import type { SourceObject, SourceUpdate } from "../dot-local/storage-contracts.js";
import { type ObjectAttributePatch } from "./object-attribute-edits.js";
/**
 * Materialize only supplied attribute fields using the source writer's semantics.
 * Nonempty maps merge recursively and retain omitted keys. Explicit empty maps
 * clear their namespace; lists replace their field. Null clears to {} or [].
 * Use the same values for a native edit preview and its guarded source write.
 */
export declare function nativeAttributeValues(current: Record<string, unknown>, input: unknown): ObjectAttributePatch;
/** Preserve unrelated source fields and materialize the same maps as the native preview. */
export declare function nativeAttributeUpdate(source: SourceObject, expectedChecksum: string, input: unknown): SourceUpdate;

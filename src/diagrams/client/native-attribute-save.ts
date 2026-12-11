import { mergeSourcePatch } from "../../subsystems/domain-objects/patch.js";
import type { SourceObject, SourceUpdate } from "../dot-local/storage-contracts.js";
import { type ObjectAttributePatch, parseObjectAttributePatch } from "./object-attribute-edits.js";

/**
 * Materialize only supplied attribute fields using the source writer's semantics.
 * Nonempty maps merge recursively and retain omitted keys. Explicit empty maps
 * clear their namespace; lists replace their field. Null clears to {} or [].
 * Use the same values for a native edit preview and its guarded source write.
 */
export function nativeAttributeValues(
  current: Record<string, unknown>,
  input: unknown,
): ObjectAttributePatch {
  const attributes = parseObjectAttributePatch(input);
  const before: Record<string, unknown> = {};
  const patch: Record<string, unknown> = {};
  for (const key of ["metadata", "tags", "flex"] as const) {
    if (!Object.hasOwn(attributes, key)) continue;
    if (Object.hasOwn(current, key)) before[key] = current[key];
    patch[key] = attributes[key] === null ? (key === "flex" ? [] : {}) : attributes[key];
  }
  return parseObjectAttributePatch(mergeSourcePatch(before, patch));
}

/** Preserve unrelated source fields and materialize the same maps as the native preview. */
export function nativeAttributeUpdate(
  source: SourceObject,
  expectedChecksum: string,
  input: unknown,
): SourceUpdate {
  if (source.checksum !== expectedChecksum)
    throw new Error(
      "The native source changed while this dialog was open. Reopen it before saving; your draft has been kept.",
    );
  const object = Object.assign(
    structuredClone(source.object),
    nativeAttributeValues(source.object, input),
  );
  return { object, body: source.body, expectedChecksum };
}

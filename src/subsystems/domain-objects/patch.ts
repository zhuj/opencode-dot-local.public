/** Plain maps merge by their authored keys; dates and other schema values are atomic. */
function isMap(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function assertPatchValues(value: unknown, depth = 0, ancestors = new Set<object>()): void {
  if (value === undefined)
    throw new Error("Source patches cannot contain undefined; omit a field to preserve it.");
  if (depth > 100) throw new Error("Source patches may contain at most 100 nested levels.");
  if (value === null || typeof value !== "object") return;
  if (Object.getOwnPropertySymbols(value).length)
    throw new Error("Source patches cannot contain symbol keys.");
  if (!Array.isArray(value) && !isMap(value)) return;
  if (ancestors.has(value)) throw new Error("Source patches cannot contain cycles.");
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.keys(value).length !== value.length)
        throw new Error("Source patch arrays cannot contain gaps or extra properties.");
      for (let index = 0; index < value.length; index++)
        assertPatchValues(value[index], depth + 1, ancestors);
    } else {
      for (const child of Object.values(value)) assertPatchValues(child, depth + 1, ancestors);
    }
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Apply explicit source fields without replacing namespaces a caller did not supply.
 * A nonempty map patches its entries recursively; an explicit empty map clears it.
 * Arrays and scalar values replace only their own field. In particular, null stays
 * null: the owning schema, rather than this helper, decides whether it is legal.
 * The caller must validate the complete result under the source's strict schema.
 */
export function mergeSourcePatch(
  previous: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  if (!isMap(previous) || !isMap(patch)) throw new Error("Source patches require plain objects.");
  assertPatchValues(patch);
  const merge = (
    before: Record<string, unknown>,
    changes: Record<string, unknown>,
    depth: number,
  ): Record<string, unknown> => {
    if (depth > 100) throw new Error("Source patches may contain at most 100 nested map levels.");
    const values = new Map(Object.entries(before));
    for (const [key, value] of Object.entries(changes)) {
      const old = values.get(key);
      values.set(
        key,
        isMap(value) && Object.keys(value).length > 0 && isMap(old)
          ? merge(old, value, depth + 1)
          : value,
      );
    }
    // fromEntries retains ordinary authored __proto__/constructor keys without
    // assigning through Object.prototype setters or touching the original source.
    return Object.fromEntries(values);
  };
  return structuredClone(merge(previous, patch, 0));
}

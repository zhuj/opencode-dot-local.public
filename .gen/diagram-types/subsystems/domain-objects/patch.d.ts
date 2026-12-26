/**
 * Apply explicit source fields without replacing namespaces a caller did not supply.
 * A nonempty map patches its entries recursively; an explicit empty map clears it.
 * Arrays and scalar values replace only their own field. In particular, null stays
 * null: the owning schema, rather than this helper, decides whether it is legal.
 * The caller must validate the complete result under the source's strict schema.
 */
export declare function mergeSourcePatch(previous: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown>;

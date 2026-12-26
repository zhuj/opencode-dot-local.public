/**
 * Domain (model/document) capacity constants.
 *
 * These bound what a model document may contain. They are deliberately
 * separate from the operational layout caps in geometry-operations.ts
 * (MAX_GEOMETRY_NODES/EDGES), which bound a single layout computation,
 * and from per-surface export/preview limits that stack on top.
 */
export const MAX_MODEL_ENTITIES = 32_768;
export const MAX_MODEL_RELATIONSHIPS = 65_536;
export const MAX_MODEL_VIEWS = 4_096;
export const MAX_MODEL_OCCURRENCES = 128_000;

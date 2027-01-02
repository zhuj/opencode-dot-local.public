import { expect } from "bun:test";

/** Intentional application-only read surface, independent of registration constants. */
export const semanticReadToolNames = [
  "semantic_catalog",
  "semantic_explain",
  "semantic_export",
  "semantic_query",
  "semantic_resolve",
  "semantic_validate",
] as const;

export function expectSemanticReadTools(names: readonly string[]): void {
  expect(names.filter((name) => name.startsWith("semantic_")).sort()).toEqual([
    ...semanticReadToolNames,
  ]);
}

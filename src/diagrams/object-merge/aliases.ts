import type { ModelDocument } from "../contracts.js";
import type { IdentityAliases, ObjectMergeLineage } from "./contracts.js";
import { compareIds } from "./values.js";

function resolve(map: Record<string, string | null> | undefined, id: string): string | null {
  const seen = new Set<string>();
  let current: string | null = id;
  while (current !== null && map && Object.hasOwn(map, current)) {
    if (seen.has(current)) throw new Error("Identity alias cycle");
    seen.add(current);
    current = map[current]!;
  }
  return current;
}
export const resolveEntityAlias = (
  document: Pick<ModelDocument, "identityAliases">,
  id: string,
): string => resolve(document.identityAliases?.entities, id) ?? id;
export const resolveRelationshipAlias = (
  document: Pick<ModelDocument, "identityAliases">,
  id: string,
): string | null => resolve(document.identityAliases?.relationships, id);

export function mergedIdentityAliases(
  before: IdentityAliases | undefined,
  additions: ObjectMergeLineage,
): IdentityAliases {
  const entities = { ...before?.entities, ...additions.entities };
  const relationships = { ...before?.relationships, ...additions.relationships };
  return {
    version: 1,
    entities: Object.fromEntries(
      Object.keys(entities)
        .sort(compareIds)
        .map((id) => [id, resolve(entities, id)!]),
    ),
    relationships: Object.fromEntries(
      Object.keys(relationships)
        .sort(compareIds)
        .map((id) => [id, resolve(relationships, id)]),
    ),
  };
}

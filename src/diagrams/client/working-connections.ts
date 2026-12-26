import type { ModelDocument, Profile } from "../contracts.js";
import { checkRelationshipCandidates } from "../domain.js";
import {
  ALL_VIEW_ID,
  allowsEdgeType,
  allowsNodeType,
  GENERAL_VIEW_TYPE_ID,
} from "../projections.js";
import { projectRequestedRelationObjects } from "../relation-objects.js";

export interface WorkingConnectionInput {
  edgeTypeId: string;
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
  /** Reconnection validates the replacement, excluding the current edge from graph limits. */
  relationshipId?: string;
  viewId?: string;
}
export interface WorkingConnectionResult {
  allowed: boolean;
  reason?: string;
}

const results = new WeakMap<
  ModelDocument,
  WeakMap<Profile, Map<string, WorkingConnectionResult>>
>();

/** Local, authoritative-rule guidance over the complete optimistic working graph. */
export function checkWorkingConnection(
  document: ModelDocument,
  profile: Profile,
  input: WorkingConnectionInput,
): WorkingConnectionResult {
  let profiles = results.get(document);
  if (!profiles) {
    profiles = new WeakMap();
    results.set(document, profiles);
  }
  let cache = profiles.get(profile);
  if (!cache) {
    cache = new Map();
    profiles.set(profile, cache);
  }
  const key = JSON.stringify(input),
    cached = cache.get(key);
  if (cached) return cached;
  const result = check(document, profile, input);
  cache.set(key, result);
  while (cache.size > 256) cache.delete(cache.keys().next().value!);
  return result;
}

function check(
  document: ModelDocument,
  profile: Profile,
  input: WorkingConnectionInput,
): WorkingConnectionResult {
  const invalid = (reason: string): WorkingConnectionResult => ({ allowed: false, reason });
  // An edge's label is connectable before its relation-object projection has
  // been used or placed. Resolve only these endpoints, without mutating the
  // working snapshot or expanding every relationship into an object card.
  const projected = projectRequestedRelationObjects({ ...document, profile }, [
    input.sourceId,
    input.targetId,
  ]);
  if (projected.length)
    document = {
      ...document,
      entities: {
        ...document.entities,
        ...Object.fromEntries(projected.map((entity) => [entity.id, entity])),
      },
    };
  const source = document.entities[input.sourceId],
    target = document.entities[input.targetId];
  if (!source || !target) return invalid("A connection endpoint is no longer available.");
  if (input.viewId && input.viewId !== ALL_VIEW_ID) {
    const view = document.views[input.viewId];
    if (!view) return invalid("This view is no longer available.");
    const type = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
    if (
      !allowsEdgeType(profile, type, input.edgeTypeId) ||
      !allowsNodeType(profile, type, source.type) ||
      !allowsNodeType(profile, type, target.type)
    )
      return invalid("This relationship or its endpoints are not allowed in this view.");
  }
  let candidate = document;
  if (input.relationshipId) {
    const current = document.relationships[input.relationshipId];
    if (!current || current.type !== input.edgeTypeId)
      return invalid("This relationship is no longer available.");
    const relationships = { ...document.relationships };
    delete relationships[input.relationshipId];
    let views = document.views;
    for (const view of Object.values(document.views)) {
      const removed = Object.values(view.edges)
        .filter((edge) => edge.relationshipId === input.relationshipId)
        .map((edge) => edge.id);
      if (!removed.length) continue;
      const edges = { ...view.edges };
      for (const id of removed) delete edges[id];
      if (views === document.views) views = { ...views };
      views[view.id] = {
        ...view,
        edges,
        ...(view.sourceMembership
          ? {
              sourceMembership: {
                ...view.sourceMembership,
                edgeIds: view.sourceMembership.edgeIds.filter((id) => !removed.includes(id)),
              },
            }
          : {}),
      };
    }
    let allLayout = document.allLayout;
    if (allLayout?.edges[input.relationshipId]) {
      allLayout = { ...allLayout, edges: { ...allLayout.edges } };
      delete allLayout.edges[input.relationshipId];
    }
    candidate = { ...document, relationships, views, ...(allLayout ? { allLayout } : {}) };
  }
  try {
    const result = checkRelationshipCandidates(
      candidate,
      profile,
      input.edgeTypeId,
      input.sourceId,
      [input.targetId],
      {
        ...(input.sourcePortId ? { sourcePortId: input.sourcePortId } : {}),
        ...(input.targetPortId ? { targetPortId: input.targetPortId } : {}),
      },
    )[0];
    return result
      ? { allowed: result.allowed, ...(result.reason ? { reason: result.reason } : {}) }
      : invalid("This connection is unavailable.");
  } catch (error) {
    return invalid(
      error instanceof Error ? error.message : "This connection could not be checked.",
    );
  }
}

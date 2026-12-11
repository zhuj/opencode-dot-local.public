import type { EstimationTree, EstimationTreeNode } from "../../subsystems/estimation/contracts.ts";
import {
  estimationKind,
  estimationRelationshipKind,
} from "../../subsystems/estimation/vocabulary.ts";
import type { Bounds, Entity, ModelSnapshot, Operation, Profile } from "../contracts.js";
import { nodeSize } from "../glsp/wire.js";
import { ALL_VIEW_ID } from "../packs/view-types.js";
import { nodeTypeForView } from "../view-representation.js";
import { getDisplayOptions } from "./presentation-state.js";
import { ApiError } from "./request-errors.js";

/** Preview state never advances a model revision, a checksum, or undo history. */
export type CreationState = "saving" | "confirmed" | "failed" | "uncertain";
export interface CreationCounts {
  saving: number;
  failed: number;
  uncertain: number;
}
export interface CreationPreviewHandle {
  confirm(snapshot: ModelSnapshot): void;
  fail(error: unknown, sent: boolean): void;
  cancel(): void;
}
export interface CreationNode {
  entity: Entity;
  occurrenceId: string;
  bounds: Bounds;
}

export function creationFailure(error: unknown, sent: boolean): CreationState {
  if (!sent) return "failed";
  // A lost response (including an unreadable HTTP 200) is not proof of rollback.
  if (
    error instanceof ApiError &&
    error.code !== "INVALID_RESPONSE" &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 499
  )
    return "failed";
  return "uncertain";
}
export function creationMessage(state: CreationState): string {
  return state === "saving"
    ? "Saving…"
    : state === "confirmed"
      ? "Saved · updating view…"
      : state === "failed"
        ? "Not saved · preview only"
        : "Not confirmed · check status";
}
export function creationCounts(states: Iterable<CreationState>): CreationCounts {
  const result = { saving: 0, failed: 0, uncertain: 0 };
  for (const state of states) if (state !== "confirmed") result[state]++;
  return result;
}

/** Only new placements are previewed; existing canonical objects stay untouched. */
export function creationNodes(
  operations: readonly Operation[],
  base: ModelSnapshot,
  profile: Profile,
  viewId: string,
): CreationNode[] {
  const display = getDisplayOptions(base.document.id);
  const created = new Map(
    operations.flatMap((operation) =>
      operation.kind === "createEntity" ? [[operation.entity.id, operation.entity] as const] : [],
    ),
  );
  const result = new Map<string, CreationNode>();
  const add = (entityId: string, occurrenceId: string, bounds?: Bounds) => {
    const entity = created.get(entityId) ?? base.document.entities[entityId];
    if (!entity || (viewId !== ALL_VIEW_ID && base.document.views[viewId]?.nodes[occurrenceId]))
      return;
    const type = profile.nodeTypes.find((type) => type.id === entity.type);
    if (!type) return;
    const appearance = nodeTypeForView(type, display, entity);
    result.set(occurrenceId, {
      entity,
      occurrenceId,
      bounds: bounds ?? { x: 72, y: 72, ...nodeSize(appearance.shape, appearance) },
    });
  };
  for (const operation of operations) {
    if (operation.kind === "addNodeOccurrence" && operation.viewId === viewId) {
      const { entityId, id, ...bounds } = operation.occurrence;
      add(entityId, id, bounds);
    } else if (
      operation.kind === "updateNodeOccurrence" &&
      operation.viewId === viewId &&
      viewId === ALL_VIEW_ID &&
      created.has(operation.occurrenceId)
    ) {
      add(operation.occurrenceId, operation.occurrenceId, operation.bounds);
    } else if (operation.kind === "includeObjects" && operation.viewId === viewId) {
      for (const id of operation.entityIds ?? []) if (created.has(id)) add(id, id);
    }
  }
  if (viewId === ALL_VIEW_ID) for (const [id] of created) if (!result.has(id)) add(id, id);
  return [...result.values()];
}

/** Layer only new estimation nodes over the already cached semantic tree. */
export function previewEstimationTree(
  tree: EstimationTree,
  operations: readonly Operation[],
  profile: Profile,
  scoped: boolean,
): EstimationTree {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const additions = operations.flatMap((operation) => {
    if (operation.kind !== "createEntity") return [];
    const kind = estimationKind(types.get(operation.entity.type), profile.id);
    return kind ? [{ entity: operation.entity, kind }] : [];
  });
  if (!additions.length) return tree;
  const byId = new Map(tree.nodes.map((node) => [node.id, node]));
  const hierarchy = [...tree.hierarchy];
  const newEdges = operations.flatMap((operation) =>
    operation.kind === "createRelationship" &&
    estimationRelationshipKind(edgeTypes.get(operation.relationship.type), profile.id) ===
      "parent-of"
      ? [operation.relationship]
      : [],
  );
  const parentEdges = new Map(newEdges.map((edge) => [edge.targetId, edge]));
  const orders = new Map(
    operations.flatMap((operation) =>
      operation.kind === "updateRelationship" && typeof operation.properties?.order === "number"
        ? [[operation.relationshipId, operation.properties.order] as const]
        : [],
    ),
  );
  for (const [id, node] of byId)
    if (node.parentRelationshipId && orders.has(node.parentRelationshipId))
      byId.set(id, { ...node, order: orders.get(node.parentRelationshipId)! });
  const roots = [...tree.roots];
  for (const { entity, kind } of additions) {
    if (byId.has(entity.id)) continue;
    const edge = parentEdges.get(entity.id),
      parent = edge && byId.get(edge.sourceId);
    if ((edge && !parent) || (scoped && !parent)) continue;
    const node: EstimationTreeNode = {
      ...entity,
      kind,
      parentId: parent?.id ?? null,
      parentRelationshipId: edge?.id ?? null,
      childIds: [],
      depth: parent ? parent.depth + 1 : 0,
      pathIds: [...(parent?.pathIds ?? []), entity.id],
      pathLabels: [...(parent?.pathLabels ?? []), entity.label],
      order: typeof edge?.properties.order === "number" ? edge.properties.order : 0,
      side:
        entity.properties.side === "left" || entity.properties.side === "right"
          ? entity.properties.side
          : "auto",
    };
    byId.set(node.id, node);
    if (parent) byId.set(parent.id, { ...parent, childIds: [...parent.childIds, node.id] });
    else roots.push(node.id);
    if (edge) hierarchy.push(edge);
  }
  for (const [id, node] of byId)
    if (node.childIds.length)
      byId.set(id, {
        ...node,
        childIds: [...node.childIds].sort(
          (a, b) =>
            (byId.get(a)?.order ?? 0) - (byId.get(b)?.order ?? 0) || (a < b ? -1 : a > b ? 1 : 0),
        ),
      });
  return { ...tree, roots, nodes: [...byId.values()], hierarchy };
}

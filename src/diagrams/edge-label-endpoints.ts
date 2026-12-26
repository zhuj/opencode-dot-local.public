import {
  type DiagramView,
  DomainError,
  type Entity,
  type ModelDocument,
  type NodeOccurrence,
  type Operation,
  type PortDefinition,
  type Profile,
} from "./contracts.js";
import { decodeEndpointKey, edgeKey, nodeKey, portKey } from "./glsp/wire.js";
import { ALL_VIEW_ID, allowsNodeType, GENERAL_VIEW_TYPE_ID } from "./projections.js";
import {
  isRelationObjectType,
  projectRequestedRelationObjects,
  relationObjectId,
  relationObjectSourceId,
} from "./relation-objects.js";
import { sha256Hex } from "./sha256.js";

/** Stable preview/persisted identity for one edge label, including repeated appearances. */
export function edgeLabelOccurrenceId(edgeOccurrenceId: string): string {
  return `edge-label-${sha256Hex(new TextEncoder().encode(JSON.stringify(["edge-label", edgeOccurrenceId]))).slice(0, 40)}`;
}

export interface EdgeConnectionEndpoint {
  occurrence: NodeOccurrence;
  entity: Entity;
  port?: PortDefinition;
  /** Present when this endpoint is the join at an edge label. */
  edgeOccurrenceId?: string;
}

/**
 * Resolve node, port and edge-label picks against one current view. New label
 * joins emit presentation operations only: their entity is the canonical,
 * readonly projection of the existing relationship, never a duplicate object.
 */
export function createEdgeEndpointResolver(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
) {
  const placements = new Map<string, EdgeConnectionEndpoint>();
  const hints: Record<string, { edgeOccurrenceId: string }> = {};
  const changes: Operation[] = [];
  let labelKeys: Map<string, string> | undefined;
  const missing = (): never => {
    throw new DomainError(
      "NODE_NOT_FOUND",
      "An endpoint in this edit is no longer visible in this view.",
    );
  };
  function resolve(key: string): EdgeConnectionEndpoint {
    const decoded = decodeEndpointKey(key);
    const node =
      decoded && Object.hasOwn(view.nodes, decoded.occurrenceId)
        ? view.nodes[decoded.occurrenceId]
        : undefined;
    const entity = node && document.entities[node.entityId];
    if (decoded && node && entity) {
      if (decoded.portId === undefined && key === nodeKey(node.id))
        return {
          occurrence: node,
          entity,
          ...(view.nodeHints?.[node.id]?.edgeOccurrenceId
            ? { edgeOccurrenceId: view.nodeHints[node.id].edgeOccurrenceId }
            : {}),
        };
      const port = entity.ports?.find((item) => item.id === decoded.portId);
      if (port && key === portKey(node.id, port.id)) return { occurrence: node, entity, port };
      return missing();
    }
    let edgeId = key.startsWith("edge:") ? key.slice(5) : undefined;
    if (!edgeId && decoded && decoded.portId === undefined) {
      labelKeys ??= new Map(
        Object.values(view.edges).flatMap(
          (edge) =>
            [
              [nodeKey(edgeLabelOccurrenceId(edge.id)), edge.id],
              ...(view.id === ALL_VIEW_ID
                ? [[nodeKey(relationObjectId(edge.relationshipId)), edge.id]]
                : []),
            ] as [string, string][],
        ),
      );
      edgeId = labelKeys.get(key);
    }
    const edge = edgeId && Object.hasOwn(view.edges, edgeId) ? view.edges[edgeId] : undefined;
    if (!edge || (key.startsWith("edge:") && key !== edgeKey(edge.id))) return missing();
    const existing = placements.get(edge.id);
    if (existing) return existing;
    const objectId = relationObjectId(edge.relationshipId);
    const pointer =
      document.entities[objectId] ??
      projectRequestedRelationObjects({ ...document, profile }, [objectId])[0];
    if (
      !pointer ||
      relationObjectSourceId(pointer) !== edge.relationshipId ||
      !isRelationObjectType(
        profile.nodeTypes.find((type) => type.id === pointer.type),
        profile.id,
      ) ||
      !allowsNodeType(profile, view.viewTypeId ?? GENERAL_VIEW_TYPE_ID, pointer.type)
    )
      throw new DomainError(
        "EDGE_ENDPOINT_UNAVAILABLE",
        "This view cannot use the relationship as a connection endpoint.",
      );
    const anchored = Object.values(view.nodes).find(
      (item) =>
        item.entityId === objectId &&
        (view.id === ALL_VIEW_ID || view.nodeHints?.[item.id]?.edgeOccurrenceId === edge.id),
    );
    if (anchored) {
      const result = { occurrence: anchored, entity: pointer, edgeOccurrenceId: edge.id };
      placements.set(edge.id, result);
      return result;
    }
    const id = view.id === ALL_VIEW_ID ? objectId : edgeLabelOccurrenceId(edge.id);
    if (Object.hasOwn(view.nodes, id) || Object.hasOwn(view.edges, id))
      throw new DomainError(
        "EDGE_ENDPOINT_COLLISION",
        "The edge label placement identifier is already used by another appearance.",
      );
    // The renderer resolves the live label position. Retain finite fallback
    // geometry for unavailable/cyclic label dependencies and older readers.
    const source = view.nodes[edge.sourceOccurrenceId],
      target = view.nodes[edge.targetOccurrenceId];
    const center = (node: NodeOccurrence | undefined) => ({
      x: node ? node.x + node.width / 2 : 0,
      y: node ? node.y + node.height / 2 : 0,
    });
    const a = center(source),
      b = center(target);
    const coordinate = (value: number) => Math.max(-1_000_000, Math.min(1_000_000, value));
    const occurrence: NodeOccurrence = {
      id,
      entityId: objectId,
      x: coordinate((a.x + b.x) / 2 - 6),
      y: coordinate((a.y + b.y) / 2 - 6),
      width: 12,
      height: 12,
    };
    const result = { occurrence, entity: pointer, edgeOccurrenceId: edge.id };
    placements.set(edge.id, result);
    if (view.id !== ALL_VIEW_ID) {
      changes.push({
        kind: "addNodeOccurrence",
        viewId: view.id,
        includeRelations: false,
        occurrence,
      });
      hints[id] = { edgeOccurrenceId: edge.id };
    }
    return result;
  }
  return {
    resolve /** Drain each new placement once; one resolver can translate a compound edit. */,
    operations: (): Operation[] => {
      const result: Operation[] = changes.splice(0);
      if (Object.keys(hints).length)
        result.push({ kind: "updateViewLayout", viewId: view.id, nodeHints: { ...hints } });
      for (const id of Object.keys(hints)) delete hints[id];
      return result;
    },
  };
}

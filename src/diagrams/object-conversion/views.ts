import type { Diagnostic, ModelDocument, Profile } from "../contracts.js";
import {
  ALL_VIEW_ID,
  allowsEdgeType,
  allowsNodeType,
  GENERAL_VIEW_TYPE_ID,
  placeNodes,
  projectView,
} from "../projections.js";
import { isRelationObjectId } from "../relation-object-identity.js";
import { sha256Hex } from "../sha256.js";
import type {
  ObjectConversionNodeChange,
  ObjectConversionRelationshipChange,
  ObjectConversionRequest,
  ObjectConversionViewImpact,
} from "./contracts.js";

const unique = (values: string[]) => [...new Set(values)].sort();
function occurrenceId(occupied: Set<string>, key: unknown): string {
  const base = `conversion-${sha256Hex(new TextEncoder().encode(JSON.stringify(key))).slice(0, 40)}`;
  let id = base,
    suffix = 1;
  while (occupied.has(id)) id = `${base}-${suffix++}`;
  occupied.add(id);
  return id;
}

/** In-place identity changes preserve every placement; copies add new placements only where their types are eligible. */
export function projectConvertedViews(
  before: ModelDocument,
  proposed: ModelDocument,
  profile: Profile,
  request: ObjectConversionRequest,
  nodes: ObjectConversionNodeChange[],
  edges: ObjectConversionRelationshipChange[],
  diagnostics: Diagnostic[],
): ObjectConversionViewImpact[] {
  const impacts: ObjectConversionViewImpact[] = [];
  const nodeBySource = new Map(nodes.map((node) => [node.sourceId, node]));
  const edgeBySource = new Map(
    edges.flatMap((edge) =>
      edge.sourceRelationshipId ? [[edge.sourceRelationshipId, edge] as const] : [],
    ),
  );
  const equivalents = new Map(
    edges.filter((edge) => edge.equivalence).map((edge) => [edge.sourceId, edge]),
  );
  for (const original of Object.values(before.views)) {
    if (request.mode !== "in-place" && request.viewId && request.viewId !== original.id) continue;
    const view = proposed.views[original.id]!,
      viewTypeId = view.viewTypeId ?? GENERAL_VIEW_TYPE_ID;
    const impact: ObjectConversionViewImpact = {
      viewId: view.id,
      name: view.name,
      viewTypeId,
      nodeOccurrenceIds: [],
      edgeOccurrenceIds: [],
      excludedEntityIds: [],
      excludedRelationshipIds: [],
      messages: [],
      blocked: false,
    };
    const occupied = new Set([...Object.keys(view.nodes), ...Object.keys(view.edges)]),
      copied = new Map<string, string>();
    for (const node of Object.values(original.nodes)) {
      const change = nodeBySource.get(node.entityId);
      if (!change) continue;
      const entity = proposed.entities[change.targetId]!;
      if (!allowsNodeType(profile, viewTypeId, entity.type)) {
        impact.excludedEntityIds.push(entity.id);
        if (request.mode === "in-place") {
          impact.blocked = true;
          diagnostics.push({
            code: "OBJECT_CONVERSION_VIEW_NODE_TYPE",
            severity: "error",
            elementIds: [view.id, node.id, entity.id],
            message: `View ${view.name} does not allow ${entity.type}. Retain the concept with a related copy or revise the view type before replacing it.`,
          });
        }
        continue;
      }
      if (request.mode === "in-place") {
        impact.nodeOccurrenceIds.push(node.id);
        continue;
      }
      const id = occurrenceId(occupied, [view.id, node.id, entity.id]);
      const bounds = placeNodes([entity], profile, Object.values(view.nodes), {
        x: Math.max(-990_000, Math.min(990_000, node.x + node.width + 48)),
        y: Math.max(-990_000, Math.min(990_000, node.y)),
      })[entity.id]!;
      view.nodes[id] = { id, entityId: entity.id, ...bounds };
      copied.set(node.id, id);
      impact.nodeOccurrenceIds.push(id);
      const equivalent = equivalents.get(change.sourceId);
      if (
        equivalent &&
        allowsEdgeType(profile, viewTypeId, equivalent.toTypeId) &&
        allowsNodeType(profile, viewTypeId, proposed.entities[node.entityId]!.type)
      ) {
        const edgeId = occurrenceId(occupied, [view.id, node.id, equivalent.targetRelationshipId]);
        view.edges[edgeId] = {
          id: edgeId,
          relationshipId: equivalent.targetRelationshipId,
          sourceOccurrenceId: node.id,
          targetOccurrenceId: id,
        };
        impact.edgeOccurrenceIds.push(edgeId);
      } else if (equivalent) impact.excludedRelationshipIds.push(equivalent.targetRelationshipId);
    }
    for (const edge of Object.values(original.edges)) {
      const change = edgeBySource.get(edge.relationshipId);
      if (!change) continue;
      if (!original.nodes[edge.sourceOccurrenceId] || !original.nodes[edge.targetOccurrenceId]) {
        diagnostics.push({
          code: "OBJECT_CONVERSION_VIEW_ENDPOINT",
          severity: "error",
          elementIds: [view.id, edge.id],
          message: `View ${view.name} contains a relationship appearance with missing endpoints. Repair the view before conversion.`,
        });
        impact.blocked = true;
        continue;
      }
      const relation = proposed.relationships[change.targetRelationshipId]!;
      const source = proposed.entities[relation.sourceId]!,
        target = proposed.entities[relation.targetId]!;
      const allowed =
        allowsEdgeType(profile, viewTypeId, relation.type) &&
        allowsNodeType(profile, viewTypeId, source.type) &&
        allowsNodeType(profile, viewTypeId, target.type);
      if (!allowed) {
        impact.excludedRelationshipIds.push(relation.id);
        if (request.mode === "in-place") {
          impact.blocked = true;
          diagnostics.push({
            code: "OBJECT_CONVERSION_VIEW_EDGE_TYPE",
            severity: "error",
            elementIds: [view.id, edge.id, relation.id],
            message: `View ${view.name} cannot display the converted relationship or its endpoint types. Use related copies or revise the view type.`,
          });
        }
        continue;
      }
      if (request.mode === "in-place") {
        impact.edgeOccurrenceIds.push(edge.id);
        continue;
      }
      const sourceId = nodeBySource.has(original.nodes[edge.sourceOccurrenceId]!.entityId)
        ? copied.get(edge.sourceOccurrenceId)
        : edge.sourceOccurrenceId;
      const targetId = nodeBySource.has(original.nodes[edge.targetOccurrenceId]!.entityId)
        ? copied.get(edge.targetOccurrenceId)
        : edge.targetOccurrenceId;
      if (!sourceId || !targetId) {
        impact.excludedRelationshipIds.push(relation.id);
        continue;
      }
      const id = occurrenceId(occupied, [view.id, edge.id, relation.id]);
      view.edges[id] = {
        id,
        relationshipId: relation.id,
        sourceOccurrenceId: sourceId,
        targetOccurrenceId: targetId,
        ...(edge.routing ? { routing: edge.routing } : {}),
        routeMode: "auto",
      };
      impact.edgeOccurrenceIds.push(id);
    }
    impact.excludedEntityIds = unique(impact.excludedEntityIds);
    impact.excludedRelationshipIds = unique(impact.excludedRelationshipIds);
    if (impact.excludedEntityIds.length || impact.excludedRelationshipIds.length)
      impact.messages.push(
        request.mode === "in-place"
          ? "Existing placements would become incompatible; replacement is blocked."
          : "Original placements remain intact. Incompatible copied types are available in All model and are not added to this typed view.",
      );
    if (impact.nodeOccurrenceIds.length || impact.edgeOccurrenceIds.length)
      impact.messages.push(
        request.mode === "in-place"
          ? "Canonical IDs, saved occurrence IDs, geometry and routes are preserved."
          : "Copies are new manual placements. Original nodes, links and layout remain unchanged.",
      );
    if (
      (impact.nodeOccurrenceIds.length || impact.excludedEntityIds.length) &&
      original.sources?.some((source) => source.enabled !== false)
    )
      impact.messages.push(
        "Saved sources are preserved without execution; their next reviewed refresh can reflect the new model.",
      );
    if (impact.messages.length) impacts.push(impact);
  }
  if (nodes.length) {
    if (request.mode !== "in-place") {
      const view = projectView(before, profile, ALL_VIEW_ID);
      const layout = (proposed.allLayout ??= { nodes: {}, edges: {} });
      // Creating nodes materializes @all positions in the domain writer. Capture
      // current fallback positions first so new identities cannot move originals.
      for (const node of Object.values(view.nodes))
        if (!isRelationObjectId(node.entityId) && !layout.nodes[node.entityId])
          layout.nodes[node.entityId] = {
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
          };
      for (const change of nodes) {
        const source = view.nodes[change.sourceId];
        const entity = proposed.entities[change.targetId]!;
        const bounds = placeNodes(
          [entity],
          profile,
          [...Object.values(view.nodes), ...Object.values(layout.nodes)],
          {
            x: Math.max(
              -990_000,
              Math.min(990_000, (source?.x ?? 0) + (source?.width ?? 172) + 48),
            ),
            y: source?.y ?? 0,
          },
        )[entity.id]!;
        layout.nodes[entity.id] = bounds;
      }
    }
    impacts.push({
      viewId: ALL_VIEW_ID,
      name: "All model",
      viewTypeId: GENERAL_VIEW_TYPE_ID,
      nodeOccurrenceIds: nodes.map((node) => node.targetId),
      edgeOccurrenceIds: edges.map((edge) => edge.targetRelationshipId),
      excludedEntityIds: [],
      excludedRelationshipIds: [],
      messages: ["The complete model includes every resulting node and relationship."],
      blocked: false,
    });
  }
  return impacts;
}

import type { EdgeOccurrence, NodeOccurrence, ObjectUsage, ViewProjection } from "../contracts.js";

export type PreviewFocus = Pick<ObjectUsage, "kind" | "objectId">;

const nodeLimit = 72;
const edgeLimit = 96;

export function previewNeighborhood(
  view: ViewProjection,
  focus: PreviewFocus,
  visibleEdges = Object.values(view.edges),
) {
  const focusNodes =
    focus.kind === "node"
      ? Object.values(view.nodes).filter((node) => node.entityId === focus.objectId)
      : [
          ...new Set(
            Object.values(view.edges)
              .filter((edge) => edge.relationshipId === focus.objectId)
              .flatMap((edge) => [edge.sourceOccurrenceId, edge.targetOccurrenceId]),
          ),
        ].map((id) => view.nodes[id]);
  const focusNodeIds = new Set(focusNodes.map((node) => node.id));
  const edges = visibleEdges.filter((edge) =>
    focus.kind === "edge"
      ? edge.relationshipId === focus.objectId
      : focusNodeIds.has(edge.sourceOccurrenceId) || focusNodeIds.has(edge.targetOccurrenceId),
  );
  const neighborhoodIds = new Set(focusNodeIds);
  const selectedNodes = new Map<string, NodeOccurrence>(
    focusNodes.slice(0, nodeLimit).map((node) => [node.id, node]),
  );
  const selectedEdges: EdgeOccurrence[] = [];
  for (const edge of edges) {
    const endpoints = new Set([edge.sourceOccurrenceId, edge.targetOccurrenceId]);
    for (const id of endpoints) neighborhoodIds.add(id);
    if (selectedEdges.length >= edgeLimit) continue;
    const missingIds = [...endpoints].filter((id) => !selectedNodes.has(id));
    if (selectedNodes.size + missingIds.length > nodeLimit) continue;
    for (const id of missingIds) selectedNodes.set(id, view.nodes[id]);
    selectedEdges.push(edge);
  }
  return {
    nodes: [...selectedNodes.values()],
    edges: selectedEdges,
    nodeCount: neighborhoodIds.size,
    edgeCount: edges.length,
  };
}

export function wholeViewPreview(
  view: ViewProjection,
  limits: { nodeLimit?: number; edgeLimit?: number } = {},
  edges = Object.values(view.edges),
) {
  const nodes = Object.values(view.nodes);
  const selectedNodes = nodes.slice(0, limits.nodeLimit ?? nodeLimit);
  const selectedIds = new Set(selectedNodes.map((node) => node.id));
  const selectedEdges = edges
    .filter(
      (edge) =>
        selectedIds.has(edge.sourceOccurrenceId) && selectedIds.has(edge.targetOccurrenceId),
    )
    .slice(0, limits.edgeLimit ?? edgeLimit);
  return {
    nodes: selectedNodes,
    edges: selectedEdges,
    nodeCount: nodes.length,
    edgeCount: edges.length,
  };
}

import type { DiagramDisplayOptions, ModelDocument, Profile } from "../contracts.js";
import { projectView } from "../projections.js";

const canonical = (value: unknown) =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );

/** Every input that can change the displayed paths or the routing quality assessment. */
export function liveRoutingSignature(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  display: DiagramDisplayOptions = {},
): string {
  const view = projectView(document, profile, viewId);
  const nodes = Object.values(view.nodes)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((node) => [
      node.id,
      node.entityId,
      node.x,
      node.y,
      node.width,
      node.height,
      document.entities[node.entityId],
    ]);
  const edges = Object.values(view.edges)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((edge) => [
      edge.id,
      edge.relationshipId,
      edge.sourceOccurrenceId,
      edge.targetOccurrenceId,
      edge.routing ?? null,
      edge.routeMode ?? null,
      edge.routingPoints ?? [],
      edge.labelPlacement ?? null,
      document.relationships[edge.relationshipId],
    ]);
  return canonical([profile, display, view.viewTypeId, view.layout, view.nodeHints, nodes, edges]);
}

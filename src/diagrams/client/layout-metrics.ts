import { viewGroupFrames, visibleViewEdges } from "../container-presentation.js";
import type { DiagramDisplayOptions, ModelDocument, Profile } from "../contracts.js";
import {
  type EdgeLengthSummary,
  polylineLength,
  summarizeEdgeLengths,
} from "../layered-layout/metrics.js";
import { portsForView } from "../port-placement.js";
import { entityCaption, projectView } from "../projections.js";
import { nodeTypeForView } from "../view-representation.js";
import { viewRoutePoints } from "./view-route-geometry.js";

export interface ViewEdgeLengths {
  summary: EdgeLengthSummary;
  labels: Record<string, string>;
}

/** Measure every visible occurrence, without thumbnail truncation or movable-node filtering. */
export function measureViewEdgeLengths(
  model: ModelDocument,
  profile: Profile,
  viewId: string,
  display: DiagramDisplayOptions = {},
): ViewEdgeLengths {
  const view = projectView(model, profile, viewId),
    ports = portsForView(model, profile, view, display);
  const groups = viewGroupFrames(model, profile, view, display);
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const renderedType = (id: string) => {
    const node = view.nodes[id],
      entity = model.entities[node.entityId],
      type = types.get(entity.type);
    return type && nodeTypeForView(type, display, entity);
  };
  const samples = visibleViewEdges(model, profile, view, groups).map((edge) => ({
    id: edge.id,
    sourceId: edge.sourceOccurrenceId,
    targetId: edge.targetOccurrenceId,
    length: polylineLength(
      viewRoutePoints(
        model,
        edge,
        view.nodes[edge.sourceOccurrenceId],
        view.nodes[edge.targetOccurrenceId],
        ports,
        renderedType(edge.sourceOccurrenceId),
        renderedType(edge.targetOccurrenceId),
        view.layout,
        groups,
      ),
    ),
  }));
  return {
    summary: summarizeEdgeLengths(samples, Object.keys(view.nodes)),
    labels: Object.fromEntries(
      Object.values(view.nodes).map((node) => {
        const entity = model.entities[node.entityId];
        return [node.id, entityCaption(entity, types.get(entity.type), model) || entity.id];
      }),
    ),
  };
}

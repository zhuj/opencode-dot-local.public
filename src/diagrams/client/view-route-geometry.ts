import { effectiveEdgeRouting } from "../connection-preferences.js";
import { groupEndpointBounds, type ViewGroupFrame } from "../container-presentation.js";
import type {
  Bounds,
  ConnectionLayoutPreferences,
  EdgeOccurrence,
  ModelDocument,
  NodeOccurrence,
  NodeType,
  Point,
  PortDefinition,
} from "../contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "../edge-anchors.js";
import { type PortTab, portTabs } from "../port-geometry.js";

const center = ({ x, y, width, height }: Bounds): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

export function viewRoutePort(
  ports: ReadonlyMap<string, readonly PortDefinition[]>,
  node: NodeOccurrence,
  portId: string | undefined,
): PortTab | undefined {
  return portId === undefined
    ? undefined
    : portTabs(ports.get(node.id), node).find((port) => port.id === portId);
}

/** Full endpoint-to-endpoint polyline used by both preview drawing and raw length measurements. */
export function viewRoutePoints(
  model: ModelDocument,
  edge: EdgeOccurrence,
  source: NodeOccurrence,
  target: NodeOccurrence,
  ports: ReadonlyMap<string, readonly PortDefinition[]>,
  sourceType?: NodeType,
  targetType?: NodeType,
  preferences?: ConnectionLayoutPreferences,
  groups?: ReadonlyMap<string, ViewGroupFrame>,
): Point[] {
  const relation = model.relationships[edge.relationshipId];
  const fromPort = viewRoutePort(ports, source, relation.sourcePortId);
  const toPort = viewRoutePort(ports, target, relation.targetPortId);
  const fromAnchor = fromPort
    ? { x: source.x + fromPort.anchor.x, y: source.y + fromPort.anchor.y }
    : undefined;
  const toAnchor = toPort
    ? { x: target.x + toPort.anchor.x, y: target.y + toPort.anchor.y }
    : undefined;
  const fromHeader = !fromPort && groupEndpointBounds(groups?.get(source.id), target.id);
  const toHeader = !toPort && groupEndpointBounds(groups?.get(target.id), source.id);
  const fromBody = fromHeader || source,
    toBody = toHeader || target;
  const bends = edge.routingPoints?.length
    ? edge.routingPoints
    : source.id === target.id
      ? [
          { x: source.x + source.width + 36, y: source.y + source.height / 3 },
          { x: source.x + source.width + 36, y: source.y - 36 },
          { x: source.x + source.width / 2, y: source.y - 36 },
        ]
      : [];
  const bodyAnchor =
    effectiveEdgeRouting(edge, preferences) === "orthogonal-rounded" &&
    edge.routeMode === "auto" &&
    bends.length
      ? orthogonalBodyAnchor
      : centerBodyAnchor;
  const first =
    fromAnchor ??
    bodyAnchor(
      fromBody,
      fromHeader ? "rect" : (sourceType?.shape ?? "rect"),
      bends[0] ?? toAnchor ?? center(toBody),
    );
  const last =
    toAnchor ??
    bodyAnchor(
      toBody,
      toHeader ? "rect" : (targetType?.shape ?? "rect"),
      bends.at(-1) ?? fromAnchor ?? center(fromBody),
    );
  return [first, ...bends, last];
}

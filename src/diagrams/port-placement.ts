import type {
  Bounds,
  DiagramDisplayOptions,
  DiagramView,
  ModelDocument,
  NodeType,
  Point,
  PortDefinition,
  PortLayoutHint,
  Profile,
} from "./contracts.js";
import { effectiveSlotDisplay } from "./slot-presentation.js";

/** Derived presentation marker; it never belongs to a semantic port source. */
export interface PlacedPort extends PortDefinition {
  layoutSide?: PortDefinition["side"];
  layoutOffset?: number;
}

export interface PortPlacementNode extends Bounds {
  id: string;
  ports?: readonly PortDefinition[];
  portHints?: Readonly<Record<string, PortLayoutHint>>;
}
export interface PortPlacementEdge {
  sourceId: string;
  targetId: string;
  sourcePortId?: string;
  targetPortId?: string;
  routingPoints?: readonly Point[];
}

/** Schema declarations order saved instance ports; removed defaults are never restored. */
export function schemaOrderedPorts(
  ports: readonly PortDefinition[] | undefined,
  type?: Pick<NodeType, "ports">,
): PortDefinition[] {
  const definitions = type?.ports ?? [];
  const ranks = new Map(definitions.map((port, index) => [port.id, index]));
  const properties = new Map(
    definitions.flatMap((port, index) => (port.property ? [[port.property, index] as const] : [])),
  );
  const rank = (port: PortDefinition) =>
    ranks.get(port.id) ??
    (port.property ? properties.get(port.property) : undefined) ??
    definitions.length;
  return [...(ports ?? [])].sort((left, right) => rank(left) - rank(right));
}

/** Presentation only: a strict majority of incident directions chooses left; ties and unused slots choose right. */
export function placePorts(
  nodes: readonly PortPlacementNode[],
  edges: readonly PortPlacementEdge[],
): Map<string, PlacedPort[]> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const votes = new Map<string, Map<string, { left: number; right: number }>>();
  const vote = (
    node: PortPlacementNode,
    other: PortPlacementNode,
    portId: string | undefined,
    bend: Point | undefined,
  ) => {
    if (portId === undefined || !node.ports?.some((port) => port.id === portId)) return;
    const middle = node.x + node.width / 2;
    const hint = bend && Number.isFinite(bend.x) ? bend.x - middle : 0;
    const direction = hint || other.x + other.width / 2 - middle;
    const slots = votes.get(node.id) ?? new Map<string, { left: number; right: number }>();
    const counts = slots.get(portId) ?? { left: 0, right: 0 };
    if (direction < 0) counts.left++;
    else counts.right++;
    slots.set(portId, counts);
    votes.set(node.id, slots);
  };
  for (const edge of edges) {
    const source = byId.get(edge.sourceId),
      target = byId.get(edge.targetId);
    if (!source || !target) continue;
    vote(source, target, edge.sourcePortId, edge.routingPoints?.[0]);
    vote(target, source, edge.targetPortId, edge.routingPoints?.at(-1));
  }
  return new Map(
    nodes.map((node) => [
      node.id,
      (node.ports ?? []).map((port) => {
        const counts = votes.get(node.id)?.get(port.id);
        const hint = node.portHints?.[port.id];
        const side =
          hint?.side && hint.side !== "auto"
            ? hint.side
            : counts && counts.left > counts.right
              ? "left"
              : "right";
        const {
          layoutSide: _previousSide,
          layoutOffset: _previousOffset,
          ...semantic
        } = port as PlacedPort;
        return {
          ...semantic,
          side,
          ...(hint?.side && hint.side !== "auto" ? { layoutSide: hint.side } : {}),
          ...(hint?.offset === undefined ? {} : { offset: hint.offset, layoutOffset: hint.offset }),
        };
      }),
    ]),
  );
}

/** Resolve the entire projected view before applying preview or selection limits. */
export function portsForView(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  display: DiagramDisplayOptions = {},
): Map<string, PlacedPort[]> {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  return placePorts(
    Object.values(view.nodes).map((node) => {
      const entity = document.entities[node.entityId];
      const ports =
        effectiveSlotDisplay(display, node.entityId) === "collapsed"
          ? []
          : schemaOrderedPorts(entity?.ports, entity && types.get(entity.type));
      return { ...node, ports, portHints: view.nodeHints?.[node.id]?.ports };
    }),
    Object.values(view.edges).flatMap((edge) => {
      const relationship = document.relationships[edge.relationshipId];
      return relationship
        ? [
            {
              sourceId: edge.sourceOccurrenceId,
              targetId: edge.targetOccurrenceId,
              ...(relationship.sourcePortId === undefined
                ? {}
                : { sourcePortId: relationship.sourcePortId }),
              ...(relationship.targetPortId === undefined
                ? {}
                : { targetPortId: relationship.targetPortId }),
              ...(edge.routingPoints === undefined ? {} : { routingPoints: edge.routingPoints }),
            },
          ]
        : [];
    }),
  );
}

import type { Point, PortDefinition, PortLayoutHint } from "../contracts.js";
import { portTabs } from "../port-geometry.js";
import { placePorts } from "../port-placement.js";
import { sameGeometryInputs } from "./geometry-cache.js";
import type { GeometryElement } from "./optimistic-geometry.js";

type Positioned = GeometryElement & { position: Point; size: { width: number; height: number } };

const placementCache = new WeakMap<GeometryElement, unknown[]>();

function placementInputs(elements: readonly GeometryElement[]): unknown[] {
  const inputs: unknown[] = [];
  for (const element of elements) {
    const args = element.args;
    const first = element.routingPoints?.[0],
      last = element.routingPoints?.at(-1);
    inputs.push(
      element,
      element.id,
      element.type,
      element.children?.length,
      element.position?.x,
      element.position?.y,
      element.size?.width,
      element.size?.height,
      element.sourceId,
      element.targetId,
      first?.x,
      first?.y,
      last?.x,
      last?.y,
      args?.namedTab,
      args?.portId,
      args?.schemaOrder,
      args?.label,
      args?.direction,
      args?.attachmentOffset,
      args?.layoutSide,
      args?.layoutOffset,
      args?.representation,
      args?.slotDisplay,
      // Detect an external overlay restoring obsolete derived slot geometry.
      args?.side,
      args?.crowded,
      args?.tabLeader,
    );
  }
  return inputs;
}

/** Recompute from final graph geometry, including neighbors and incident edges, without routing side effects. */
export function updateNamedPortGeometry(root: GeometryElement): boolean {
  const elements: GeometryElement[] = [];
  const walk = (element: GeometryElement) => {
    elements.push(element);
    element.children?.forEach(walk);
  };
  walk(root);
  const inputs = placementInputs(elements),
    previous = placementCache.get(root);
  if (previous && sameGeometryInputs(previous, inputs)) return false;
  const nodes = elements.filter((element): element is Positioned =>
    Boolean(
      (element.type === "node" || element.type.startsWith("node:")) &&
        element.position &&
        element.size,
    ),
  );
  const nodeIds = new Set(nodes.map((node) => node.id));
  const owner = new Map<string, { nodeId: string; portId?: string }>();
  const named = new Map<string, GeometryElement[]>();
  const definitions = new Map<string, PortDefinition[]>();
  const hints = new Map<string, Record<string, PortLayoutHint>>();
  for (const node of nodes) {
    for (const port of node.children ?? [])
      owner.set(port.id, {
        nodeId: node.id,
        ...(typeof port.args?.portId === "string" ? { portId: port.args.portId } : {}),
      });
    const ports = (
      node.args?.representation === "structree" && node.args?.slotDisplay === "expanded"
        ? (node.children ?? [])
        : []
    )
      .filter((port) => port.args?.namedTab === true)
      .map((port, index) => ({ port, index }))
      .sort(
        (left, right) =>
          Number(left.port.args?.schemaOrder ?? left.index) -
          Number(right.port.args?.schemaOrder ?? right.index),
      )
      .map(({ port }) => port);
    named.set(node.id, ports);
    hints.set(
      node.id,
      Object.fromEntries(
        ports.map((port) => {
          const side = port.args?.layoutSide;
          return [
            String(port.args?.portId),
            {
              ...(["left", "right", "top", "bottom"].includes(String(side))
                ? { side: side as PortDefinition["side"] }
                : {}),
              ...(typeof port.args?.layoutOffset === "number"
                ? { offset: port.args.layoutOffset }
                : {}),
            },
          ];
        }),
      ),
    );
    definitions.set(
      node.id,
      ports.map((port) => ({
        id: String(port.args?.portId),
        label: String(port.args?.label ?? ""),
        direction:
          port.args?.direction === "in" || port.args?.direction === "out"
            ? port.args.direction
            : "both",
        side: "right",
        ...(typeof port.args?.attachmentOffset === "number"
          ? { offset: port.args.attachmentOffset }
          : {}),
      })),
    );
  }
  const endpoint = (id: string): { nodeId: string; portId?: string } | undefined =>
    nodeIds.has(id) ? { nodeId: id } : owner.get(id);
  const edges = elements.flatMap((edge) => {
    if (typeof edge.sourceId !== "string" || typeof edge.targetId !== "string") return [];
    const source = endpoint(edge.sourceId),
      target = endpoint(edge.targetId);
    return source && target
      ? [
          {
            sourceId: source.nodeId,
            targetId: target.nodeId,
            ...(source.portId !== undefined ? { sourcePortId: source.portId } : {}),
            ...(target.portId !== undefined ? { targetPortId: target.portId } : {}),
            ...(edge.routingPoints ? { routingPoints: edge.routingPoints } : {}),
          },
        ]
      : [];
  });
  const placed = placePorts(
    nodes.map((node) => ({
      id: node.id,
      ...node.position,
      ...node.size,
      ports: definitions.get(node.id) ?? [],
      portHints: hints.get(node.id),
    })),
    edges,
  );
  let changed = false;
  for (const node of nodes) {
    const tabs = new Map(portTabs(placed.get(node.id), node.size).map((tab) => [tab.id, tab]));
    for (const port of named.get(node.id) ?? []) {
      const tab = tabs.get(String(port.args?.portId));
      if (!tab) continue;
      const args = (port.args ??= {});
      const leader = JSON.stringify(tab.leader ?? []);
      if (
        port.position?.x !== tab.x ||
        port.position?.y !== tab.y ||
        port.size?.width !== tab.width ||
        port.size?.height !== tab.height ||
        args.side !== tab.side ||
        args.crowded !== tab.crowded ||
        args.tabLeader !== leader
      ) {
        changed = true;
        port.position = { x: tab.x, y: tab.y };
        port.size = { width: tab.width, height: tab.height };
        args.side = tab.side;
        args.crowded = tab.crowded;
        args.tabLeader = leader;
      }
    }
  }
  placementCache.set(root, changed ? placementInputs(elements) : inputs);
  return changed;
}

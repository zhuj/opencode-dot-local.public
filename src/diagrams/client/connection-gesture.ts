import type { GEdge } from "@eclipse-glsp/client";
import type {
  EdgeRouting,
  EdgeType,
  ModelSnapshot,
  Operation,
  Point,
  PreviewResult,
  Profile,
} from "../contracts.js";
import { captionAppearanceFromArgs, captionPositionFromArgs } from "../edge-labels.js";
import { edgeType, nodeType } from "../glsp/wire.js";
import { type PortSide, portOuterAnchor } from "../port-geometry.js";
import { allowsEdgeType } from "../projections.js";
import { effectiveSlotDisplay } from "../slot-presentation.js";
import {
  type DisplayedVersion,
  guardedArgs,
  innerCoordinate,
  orthogonalPoints,
} from "./bend-gesture.js";
import { type GridSettings, snapCoordinate } from "./grid.js";
import { getDisplayOptions } from "./presentation-state.js";
import { WorkspaceNode, WorkspacePort } from "./profile-views.js";
import { checkWorkingConnection } from "./working-connections.js";

export const AUTO_CONNECTION_TYPE = "@auto";

export interface ConnectionEndpoint {
  id: string;
  element: WorkspaceNode | WorkspacePort;
  node: WorkspaceNode;
  entityId: string;
  occurrenceId: string;
  portId?: string;
  direction?: string;
  edgeTypes?: string[];
  point: Point;
  anchor: Point;
}

type AutoEndpoint = Pick<ConnectionEndpoint, "id" | "entityId" | "occurrenceId" | "portId">;
export interface AutoConnectionRequest {
  source: AutoEndpoint;
  target: AutoEndpoint;
  routingPoints: Point[];
  routing?: EdgeRouting;
  routeMode?: "auto" | "manual";
  position: { clientX: number; clientY: number };
  version: DisplayedVersion;
  signal: AbortSignal;
}

export const autoEndpoint = ({
  id,
  entityId,
  occurrenceId,
  portId,
}: ConnectionEndpoint): AutoEndpoint => ({
  id,
  entityId,
  occurrenceId,
  ...(portId ? { portId } : {}),
});

export interface ConnectionResult {
  allowed: boolean;
  reason?: string;
}

export function connectionEndpoint(
  element: unknown,
  point?: Point,
): ConnectionEndpoint | undefined {
  const node = element instanceof WorkspacePort ? element.parent : element;
  if (!(node instanceof WorkspaceNode)) return undefined;
  const { entityId, occurrenceId } = node.args ?? {};
  if (typeof entityId !== "string" || typeof occurrenceId !== "string") return undefined;
  const { x, y, width, height } = node.bounds;
  const anchor = { x: x + width / 2, y: y + height / 2 };
  const endpoint = {
    id: node.id,
    element: node,
    node,
    entityId,
    occurrenceId,
    point: node.args?.edgeLabelAnchor === true ? anchor : (point ?? anchor),
    anchor,
  };
  if (!(element instanceof WorkspacePort)) return endpoint;
  const { portId, direction, edgeTypes } = element.args ?? {};
  if (typeof portId !== "string") return undefined;
  const attachment = portOuterAnchor(element.bounds, element.args?.side as PortSide);
  const portCenter = { x: x + attachment.x, y: y + attachment.y };
  return {
    ...endpoint,
    id: element.id,
    element,
    portId,
    direction: typeof direction === "string" ? direction : undefined,
    edgeTypes:
      typeof edgeTypes === "string" && edgeTypes ? (JSON.parse(edgeTypes) as string[]) : undefined,
    point: portCenter,
    anchor: portCenter,
  };
}

function canConnect(
  endpoint: ConnectionEndpoint,
  type: EdgeType,
  end: "source" | "target",
): boolean {
  const types = end === "source" ? type.sources : type.targets;
  return (
    types.some((id) => nodeType(id) === endpoint.node.type) &&
    endpoint.direction !== (end === "source" ? "in" : "out") &&
    (endpoint.edgeTypes === undefined || endpoint.edgeTypes.includes(type.id))
  );
}

export interface CreateConnection {
  kind: "create";
  endpoint: ConnectionEndpoint;
  type: EdgeType;
}

export interface AutoConnection {
  kind: "auto";
  endpoint: ConnectionEndpoint;
}

export interface ReconnectConnection {
  kind: "reconnect";
  edge: GEdge;
  type: EdgeType;
  side: "source" | "target";
  source: ConnectionEndpoint;
  target: ConnectionEndpoint;
}

export function creationType(
  profile: Profile,
  viewType: string,
  endpoint: ConnectionEndpoint,
  preferred?: string,
): EdgeType | undefined {
  const valid = (type: EdgeType) =>
    allowsEdgeType(profile, viewType, type.id) && canConnect(endpoint, type, "source");
  return profile.edgeTypes.find((type) => (!preferred || type.id === preferred) && valid(type));
}

export function orthogonalConnection(
  source: ConnectionEndpoint,
  target: ConnectionEndpoint,
  waypoints: Point[] = [],
  grid?: GridSettings,
): Point[] {
  const from = source.anchor;
  const to = target.anchor;
  if (!waypoints.length && !source.portId && !target.portId && source.node.id === target.node.id) {
    const { x, y, width } = source.node.bounds;
    const runX = snapCoordinate(x + width + 36, grid);
    const runY = snapCoordinate(y - 36, grid);
    return [
      { x: runX, y: from.y },
      { x: runX, y: runY },
      { x: to.x, y: runY },
    ];
  }
  if (waypoints.length || (!grid?.enabled && (source.portId || target.portId))) {
    return orthogonalPoints([from, ...waypoints, to]).slice(1, -1);
  }
  return orthogonalRun(
    from,
    to,
    Math.max(source.node.bounds.width, target.node.bounds.width) / 2,
    Math.max(source.node.bounds.height, target.node.bounds.height) / 2,
    grid,
  );
}

export function orthogonalRun(
  from: Point,
  to: Point,
  halfWidth: number,
  halfHeight: number,
  grid?: GridSettings,
): Point[] {
  const dx = Math.abs(from.x - to.x);
  const dy = Math.abs(from.y - to.y);
  if (dx < 0.01 || dy < 0.01) return [];
  // A midpoint run keeps a corner out of similarly aligned node bodies.
  const vertical = dx <= halfWidth && dy > halfHeight;
  const horizontal = dy <= halfHeight && dx > halfWidth;
  if (vertical || (grid?.enabled && !horizontal && dy > dx)) {
    const middle = innerCoordinate(from.y, to.y, 0.5, grid);
    return [
      { x: from.x, y: middle },
      { x: to.x, y: middle },
    ];
  }
  if (grid?.enabled || horizontal) {
    const middle = innerCoordinate(from.x, to.x, 0.5, grid);
    return [
      { x: middle, y: from.y },
      { x: middle, y: to.y },
    ];
  }
  return orthogonalPoints([from, to]).slice(1, -1);
}

export function reconnection(
  profile: Profile,
  edge: GEdge,
  side: "source" | "target",
): ReconnectConnection | undefined {
  const type = profile.edgeTypes.find((candidate) => edgeType(candidate.id) === edge.type);
  const source = connectionEndpoint(edge.source);
  const target = connectionEndpoint(edge.target);
  return source && target && type
    ? { kind: "reconnect", edge, side, type, source, target }
    : undefined;
}

export function existingEndpoints(
  connection: CreateConnection | ReconnectConnection,
  candidate: ConnectionEndpoint,
) {
  if (connection.kind === "create") return { source: connection.endpoint, target: candidate };
  return connection.side === "source"
    ? { source: candidate, target: connection.target }
    : { source: connection.source, target: candidate };
}

const invalid = (reason: string): ConnectionResult => ({ allowed: false, reason });

export async function validateConnection(
  modelId: string,
  viewId: string,
  connection: CreateConnection | ReconnectConnection,
  candidate: ConnectionEndpoint,
  version: DisplayedVersion,
  signal: AbortSignal,
  working?: ModelSnapshot,
  profile?: Profile,
): Promise<ConnectionResult> {
  const { type } = connection;
  const { source, target } = existingEndpoints(connection, candidate);
  const display = getDisplayOptions(modelId);
  const relationshipId =
    connection.kind === "reconnect" ? connection.edge.args?.relationshipId : undefined;
  const relationship =
    working && typeof relationshipId === "string"
      ? working.document.relationships[relationshipId]
      : undefined;
  const originalPort = (side: "source" | "target"): string | undefined => {
    if (connection.kind !== "reconnect") return undefined;
    const key = side === "source" ? "sourcePortId" : "targetPortId";
    const saved = working ? relationship?.[key] : connection.edge.args?.[key];
    return typeof saved === "string" && saved ? saved : connection[side].portId;
  };
  const retainedPort = (
    endpoint: ConnectionEndpoint,
    side: "source" | "target",
  ): string | undefined =>
    endpoint.portId ??
    (connection.kind === "reconnect" &&
    endpoint.occurrenceId === connection[side].occurrenceId &&
    effectiveSlotDisplay(display, endpoint.entityId) === "collapsed"
      ? originalPort(side)
      : undefined);
  const sourcePortId = retainedPort(source, "source"),
    targetPortId = retainedPort(target, "target");
  if (!canConnect(source, type, "source") || !canConnect(target, type, "target")) {
    return invalid(`${type.label} cannot connect these node or port types.`);
  }
  if (!type.allowSelf && source.entityId === target.entityId)
    return invalid(`${type.label} cannot connect a node to itself.`);
  if (
    type.connections &&
    !type.connections.some(
      (item) =>
        nodeType(item.source) === source.node.type && nodeType(item.target) === target.node.type,
    )
  ) {
    return invalid(`${type.label} cannot connect these node types.`);
  }
  if (working && profile) {
    if (signal.aborted) throw new DOMException("Connection checking was cancelled.", "AbortError");
    if (working.document.id !== modelId)
      return invalid("The model changed. Start the connection again.");
    if (connection.kind === "reconnect" && typeof relationshipId !== "string")
      return invalid("This relationship is unavailable.");
    return checkWorkingConnection(working.document, profile, {
      viewId,
      edgeTypeId: type.id,
      sourceId: source.entityId,
      targetId: target.entityId,
      ...(sourcePortId ? { sourcePortId } : {}),
      ...(targetPortId ? { targetPortId } : {}),
      ...(typeof relationshipId === "string" ? { relationshipId } : {}),
    });
  }
  const url = `/api/models/${encodeURIComponent(modelId)}`;
  if (connection.kind === "create") {
    const query = new URLSearchParams({
      edgeType: type.id,
      sourceId: source.entityId,
      targetId: target.entityId,
    });
    if (source.portId) query.set("sourcePortId", source.portId);
    if (target.portId) query.set("targetPortId", target.portId);
    const response = await fetch(`${url}/targets?${query}`, { signal });
    if (!response.ok) return invalid("The connection could not be checked.");
    const result = (await response.json()) as ConnectionResult[];
    return result[0] ?? invalid("This connection is unavailable.");
  }
  if (source.id === connection.source.id && target.id === connection.target.id)
    return { allowed: true };
  const args = connection.edge.args ?? {};
  const { occurrenceId, routing, routeMode } = args;
  const labelPlacement = captionPositionFromArgs(args);
  if (typeof relationshipId !== "string" || typeof occurrenceId !== "string")
    return invalid("This relationship is unavailable.");
  const labelAppearance = working
    ? working.document.views[viewId]?.edges[occurrenceId]?.labelAppearance
    : captionAppearanceFromArgs(args);
  const changedRelationship =
    source.entityId !== connection.source.entityId ||
    target.entityId !== connection.target.entityId ||
    sourcePortId !== originalPort("source") ||
    targetPortId !== originalPort("target");
  const operations: Operation[] = [];
  if (viewId !== "@all") {
    const hints: Record<string, { edgeOccurrenceId: string }> = {};
    for (const endpoint of [source, target]) {
      const edgeOccurrenceId = endpoint.node.args?.edgeOccurrenceId;
      if (
        endpoint.node.args?.edgeLabelVirtual !== true ||
        typeof edgeOccurrenceId !== "string" ||
        hints[endpoint.occurrenceId]
      )
        continue;
      operations.push({
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: {
          id: endpoint.occurrenceId,
          entityId: endpoint.entityId,
          ...endpoint.node.bounds,
        },
      });
      hints[endpoint.occurrenceId] = { edgeOccurrenceId };
    }
    if (Object.keys(hints).length)
      operations.push({ kind: "updateViewLayout", viewId, nodeHints: hints });
  }
  if (changedRelationship)
    operations.push({
      kind: "updateRelationship",
      relationshipId,
      sourceId: source.entityId,
      targetId: target.entityId,
      sourcePortId: sourcePortId ?? null,
      targetPortId: targetPortId ?? null,
    });
  if (
    viewId !== "@all" &&
    (source.occurrenceId !== connection.source.occurrenceId ||
      target.occurrenceId !== connection.target.occurrenceId)
  ) {
    operations.push(
      { kind: "removeOccurrence", viewId, occurrenceId },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: occurrenceId,
          relationshipId,
          sourceOccurrenceId: source.occurrenceId,
          targetOccurrenceId: target.occurrenceId,
          ...(routing === "smooth" || routing === "polyline" || routing === "orthogonal-rounded"
            ? { routing }
            : {}),
          routingPoints: connection.edge.routingPoints.map(({ x, y }) => ({ x, y })),
          ...(routeMode === "auto" || routeMode === "manual" ? { routeMode } : {}),
          ...(labelPlacement ? { labelPlacement } : {}),
          ...(labelAppearance ? { labelAppearance } : {}),
        },
      },
    );
  }
  const response = await fetch(`${url}/preview`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", "X-Diagram-Client": "1" },
    body: JSON.stringify({ ...guardedArgs(version), operations }),
  });
  if (response.status === 409) return invalid("The model changed. Try reconnecting again.");
  if (!response.ok) return invalid("The reconnection could not be checked.");
  const preview = (await response.json()) as PreviewResult;
  return preview.valid
    ? { allowed: true }
    : invalid(
        preview.diagnostics.find((issue) => issue.severity === "error")?.message ??
          "This reconnection is unavailable.",
      );
}

import type { Bounds, Point } from "./contracts.js";
import { orthogonalBodyAnchor } from "./edge-anchors.js";
import { type PortSide, portOutward, portTabs } from "./port-geometry.js";
import { type SchematicSpatialIndex, schematicRound, segmentBounds } from "./schematic-geometry.js";
import {
  type SchematicRoutedEdge,
  schematicSegmentCrossesBounds,
  schematicSharingKey,
} from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";

export interface SchematicEndpoint {
  anchor: Point;
  stub: Point;
  side: PortSide;
  nodeId: string;
  portId?: string;
  lead: Point[];
}
export interface SchematicEndpointWork {
  edge: SchematicEdge;
  source: SchematicEndpoint;
  target: SchematicEndpoint;
}
type Obstacle = Bounds & { id: string };
interface Incident {
  edge: SchematicEdge;
  end: "source" | "target";
  endpoint?: SchematicEndpoint;
  anchor: Point;
  next?: Point;
}

const horizontal = (side: PortSide) => side === "left" || side === "right";
const transverse = (point: Point, side: PortSide) => (horizontal(side) ? point.y : point.x);
const shifted = (point: Point, side: PortSide, normal: number, tangent: number): Point => {
  const outward = portOutward(side);
  return {
    x: schematicRound(point.x + outward.x * normal + (horizontal(side) ? 0 : tangent)),
    y: schematicRound(point.y + outward.y * normal + (horizontal(side) ? tangent : 0)),
  };
};

function clearLead(
  node: SchematicNode,
  endpoint: SchematicEndpoint,
  lead: readonly Point[],
  obstacles: SchematicSpatialIndex<Obstacle>,
): boolean {
  const tabs = portTabs(node.ports, node.occurrence);
  for (let index = 1; index < lead.length; index++) {
    const a = lead[index - 1],
      b = lead[index];
    // A nonrectangular body's outward normal starts within its bounding rectangle.
    // Named tabs receive no such exemption, and every neighboring tab is checked.
    if (
      (endpoint.portId !== undefined || index > 1) &&
      schematicSegmentCrossesBounds(a, b, node.occurrence)
    )
      return false;
    if (
      tabs.some(
        (tab) =>
          tab.id !== endpoint.portId &&
          schematicSegmentCrossesBounds(a, b, {
            x: node.occurrence.x + tab.x,
            y: node.occurrence.y + tab.y,
            width: tab.width,
            height: tab.height,
          }),
      )
    )
      return false;
    if (
      obstacles
        .query(segmentBounds(a, b, 0.01))
        .some((rect) => rect.id !== endpoint.nodeId && schematicSegmentCrossesBounds(a, b, rect))
    )
      return false;
  }
  return true;
}

function fixedSide(
  node: SchematicNode,
  portId: string | undefined,
  anchor: Point,
  next?: Point,
): PortSide {
  const tab =
    portId === undefined
      ? undefined
      : portTabs(node.ports, node.occurrence).find((port) => port.id === portId);
  if (tab) return tab.side;
  const dx = (next?.x ?? anchor.x) - anchor.x,
    dy = (next?.y ?? anchor.y) - anchor.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
  if (Math.abs(dy) > 0.001) return dy < 0 ? "top" : "bottom";
  const bounds = node.occurrence;
  return [
    ["left", Math.abs(anchor.x - bounds.x)],
    ["right", Math.abs(anchor.x - bounds.x - bounds.width)],
    ["top", Math.abs(anchor.y - bounds.y)],
    ["bottom", Math.abs(anchor.y - bounds.y - bounds.height)],
  ].sort((a, b) => Number(a[1]) - Number(b[1]))[0][0] as PortSide;
}

/**
 * Keep exact named anchors. Different semantic groups leave them on different
 * tiny rays; matching groups retain a common lead and fork only outside tabs.
 * Body endpoints instead occupy separate normal attachment slots.
 */
export function assignSchematicEndpointLanes(
  work: readonly SchematicEndpointWork[],
  nodes: ReadonlyMap<string, SchematicNode>,
  obstacles: SchematicSpatialIndex<Obstacle>,
  fixed: readonly SchematicRoutedEdge[],
  sharedTrunks = false,
  shouldStop?: () => boolean,
  minimumDistance = 6,
  separateInitialLeads = false,
  fullBodySearch = false,
): Set<string> {
  const compare = (a: string, b: string) =>
    sharedTrunks ? (a < b ? -1 : a > b ? 1 : 0) : a.localeCompare(b);
  const families = new Map<
    string,
    { node: SchematicNode; side: PortSide; portId?: string; incidents: Incident[] }
  >();
  const add = (
    edge: SchematicEdge,
    end: "source" | "target",
    anchor: Point,
    side: PortSide,
    endpoint?: SchematicEndpoint,
    next?: Point,
  ) => {
    const nodeId =
      end === "source" ? edge.occurrence.sourceOccurrenceId : edge.occurrence.targetOccurrenceId;
    const node = nodes.get(nodeId);
    if (!node) return;
    const portId =
      node.slotDisplay === "collapsed"
        ? undefined
        : end === "source"
          ? edge.relationship.sourcePortId
          : edge.relationship.targetPortId;
    const key = JSON.stringify([nodeId, side, portId ?? null]);
    const family = families.get(key) ?? {
      node,
      side,
      ...(portId === undefined ? {} : { portId }),
      incidents: [],
    };
    family.incidents.push({
      edge,
      end,
      anchor,
      ...(endpoint ? { endpoint } : {}),
      ...(next ? { next } : {}),
    });
    families.set(key, family);
  };
  for (const item of work)
    for (const end of ["source", "target"] as const)
      add(item.edge, end, item[end].anchor, item[end].side, item[end]);
  for (const { edge, points } of fixed)
    for (const end of ["source", "target"] as const) {
      const source = end === "source",
        node = nodes.get(
          source ? edge.occurrence.sourceOccurrenceId : edge.occurrence.targetOccurrenceId,
        );
      const anchor = source ? points[0] : points.at(-1),
        next = source ? points[1] : points.at(-2);
      if (!node || !anchor) continue;
      const portId = source ? edge.relationship.sourcePortId : edge.relationship.targetPortId;
      add(edge, end, anchor, fixedSide(node, portId, anchor, next), undefined, next);
    }
  const failed = new Set<string>();
  for (const { node, side, portId, incidents } of families.values()) {
    if (shouldStop?.()) return failed;
    const grouped = new Map<string, Incident[]>();
    for (const incident of incidents) {
      const key =
          schematicSharingKey(incident.edge, incident.end, nodes) +
          (separateInitialLeads ? JSON.stringify(incident.edge.occurrence.id) : ""),
        group = grouped.get(key) ?? [];
      group.push(incident);
      grouped.set(key, group);
    }
    const groups = [...grouped].sort(([a], [b]) => compare(a, b));
    const bodySpan = horizontal(side) ? node.occurrence.height : node.occurrence.width;
    const bodyMiddle = (horizontal(side) ? node.occurrence.y : node.occurrence.x) + bodySpan / 2;
    const usedBody = incidents
      .filter((item) => !item.endpoint)
      .map((item) => transverse(item.anchor, side));
    const usedNamed: number[] = [];
    const usedStubCoordinates: number[] = [];
    for (const item of incidents.filter((item) => !item.endpoint && item.next)) {
      const normal = portOutward(side),
        dx = item.next!.x - item.anchor.x,
        dy = item.next!.y - item.anchor.y;
      const distance = dx * normal.x + dy * normal.y;
      if (distance > 0.001) usedNamed.push((horizontal(side) ? dy : dx) / distance);
    }
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      if (shouldStop?.()) return failed;
      const [, group] = groups[groupIndex],
        active = group
          .filter((item) => item.endpoint)
          .sort((a, b) => compare(a.edge.occurrence.id, b.edge.occurrence.id));
      if (!active.length) continue;
      const example = active[0].endpoint!,
        retained = group.find((item) => !item.endpoint);
      const normal = portOutward(side),
        distance =
          (example.stub.x - example.anchor.x) * normal.x +
          (example.stub.y - example.anchor.y) * normal.y;
      const centered = (groupIndex + 0.5) / groups.length - 0.5;
      const wanted =
        portId === undefined
          ? retained
            ? transverse(retained.anchor, side) - bodyMiddle
            : centered * Math.min(Math.max(0, bodySpan - 16), groups.length * minimumDistance)
          : retained?.next &&
              (retained.next.x - retained.anchor.x) * normal.x +
                (retained.next.y - retained.anchor.y) * normal.y >
                0.001
            ? ((transverse(retained.next, side) - transverse(retained.anchor, side)) /
                ((retained.next.x - retained.anchor.x) * normal.x +
                  (retained.next.y - retained.anchor.y) * normal.y)) *
              distance
            : centered * 6;
      const offsets = [wanted];
      for (let step = 1; step <= 64; step++)
        offsets.push(wanted + step * 0.25, wanted - step * 0.25);
      if (fullBodySearch && portId === undefined) {
        // Incremental balanced routing can fill central slots before outer
        // slots are considered. Search the complete body without changing
        // existing legacy endpoint allocation or moving retained anchors.
        for (const value of usedBody)
          offsets.push(value - bodyMiddle + minimumDistance, value - bodyMiddle - minimumDistance);
        for (let step = 1; step <= Math.ceil(bodySpan / Math.max(4, minimumDistance)); step++)
          offsets.push(wanted + step * minimumDistance, wanted - step * minimumDistance);
        offsets.push(-bodySpan / 2 + 4, bodySpan / 2 - 4);
      }
      let accepted = false;
      for (const offset of offsets) {
        if (shouldStop?.()) return failed;
        if (portId === undefined) {
          if (Math.abs(offset) > Math.max(0, bodySpan / 2 - 4)) continue;
          if (
            !retained &&
            usedBody.some(
              (value) =>
                Math.abs(value - bodyMiddle - offset) <
                (separateInitialLeads ? minimumDistance - 0.001 : 0.001),
            )
          )
            continue;
        } else {
          // Stay inside this tab's own transverse strip until beyond every sibling.
          if (Math.abs(offset) > 4) continue;
          if (!retained && usedNamed.some((slope) => Math.abs(slope - offset / distance) < 1e-6))
            continue;
        }
        const junction = shifted(example.stub, side, 0, offset);
        const anchor =
          portId === undefined
            ? orthogonalBodyAnchor(node.occurrence, node.type.shape, junction)
            : example.anchor;
        // Constructed channels split matching groups outside their common lead;
        // keep that physical trunk intact instead of allocating per-edge forks.
        const separateNamedFan = separateInitialLeads && portId !== undefined && groups.length > 1;
        const fanCount = separateNamedFan ? groups.length : active.length;
        for (const fanDistance of !sharedTrunks && fanCount > 1
          ? [Math.max(6, minimumDistance), 6, 3, 1]
          : [0]) {
          for (const scale of !sharedTrunks && fanCount > 1
            ? [1, 0.5, 0.25, 0.125, 0.03125]
            : [1]) {
            const leads = active.map((item, index) => {
              const fanIndex = separateNamedFan ? groupIndex : index;
              const fork =
                !sharedTrunks && fanCount > 1
                  ? ((fanIndex + 0.5) / fanCount - 0.5) *
                    Math.min(8, fanCount) *
                    minimumDistance *
                    scale
                  : 0;
              const stub = shifted(junction, side, fanDistance, fork);
              return { item, stub, lead: [anchor, junction, ...(fanDistance ? [stub] : [])] };
            });
            // Different groups can have distinct initial rays yet land on the
            // same outgoing line. Give every core its own departure lane.
            if (
              leads.some(({ stub }) =>
                usedStubCoordinates.some(
                  (value) => Math.abs(value - transverse(stub, side)) < 0.001,
                ),
              )
            )
              continue;
            if (!leads.every(({ item, lead }) => clearLead(node, item.endpoint!, lead, obstacles)))
              continue;
            for (const { item, stub, lead } of leads)
              Object.assign(item.endpoint!, { anchor: { ...anchor }, stub, lead });
            usedStubCoordinates.push(...leads.map(({ stub }) => transverse(stub, side)));
            if (portId === undefined) usedBody.push(bodyMiddle + offset);
            else usedNamed.push(offset / distance);
            accepted = true;
            break;
          }
          if (accepted) break;
        }
        if (accepted) break;
      }
      if (!accepted) active.forEach((item) => failed.add(item.edge.occurrence.id));
    }
  }
  return failed;
}

import type { GEdge } from "@eclipse-glsp/client";
import type { Point } from "../contracts.js";
import { recenterOrthogonalRoute } from "../edge-route-editing.js";
import type { SnapshotVersion } from "../snapshot-order.js";
import { edgeRouting, type WorkspaceEdgeRouter } from "./edge-router.js";
import { type GridSettings, snapCoordinate, snapPoint } from "./grid.js";
import { nearestRoutePoint, routeSegments } from "./routing.js";

export type DisplayedVersion = SnapshotVersion;

export const guardedArgs = ({ revision, checksum }: DisplayedVersion) => ({
  expectedRevision: revision,
  expectedChecksum: checksum,
});

export function edgeBends(edge: GEdge, router: WorkspaceEdgeRouter): Point[] {
  const bends = edge.routingPoints.length ? edge.routingPoints : router.defaultBends(edge);
  return bends.map(({ x, y }) => ({ x, y }));
}

export interface BendDrag {
  points: Point[];
  point: Point;
  index: number;
  existing: boolean;
  segment?: { route: Point[]; index: number; coordinate?: number };
  orthogonalRoute?: Point[];
}

const same = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

export function orthogonalPoints(points: readonly Point[]): Point[] {
  return points.flatMap((point, index) => {
    const previous = points[index - 1];
    if (!previous) return [point];
    if (same(previous.x, point.x) && same(previous.y, point.y)) return [];
    if (same(previous.x, point.x) || same(previous.y, point.y)) return [point];
    return [{ x: point.x, y: previous.y }, point];
  });
}

export function beginBendDrag(
  edge: GEdge,
  router: WorkspaceEdgeRouter,
  position: Point,
  bendIndex?: number,
  orthogonal = false,
): BendDrag | undefined {
  const points = edgeBends(edge, router);
  const routing = edgeRouting(edge);
  const route = router.route(edge).map(({ x, y }) => ({ x, y }));
  const aligned =
    (orthogonal || routing === "orthogonal-rounded") &&
    routing !== "smooth" &&
    route.every((p, i) => i === 0 || same(p.x, route[i - 1].x) || same(p.y, route[i - 1].y));
  const centers = aligned ? router.endpointCenters(edge) : undefined;
  // Hit testing uses the visible outline. Editing uses virtual centers, so a
  // resize about an unchanged center cannot change the next bend's position.
  const virtual: (Point & { editIndex?: number })[] = centers
    ? recenterOrthogonalRoute(
        route.map((point, editIndex) => ({ ...point, editIndex })),
        centers.source,
        centers.target,
      )
    : route.map((point, editIndex) => ({ ...point, editIndex }));
  const editingRoute = virtual.map(({ x, y }) => ({ x, y }));
  const editingPoints = aligned ? editingRoute.slice(1, -1) : points;
  const mappedIndex = (index: number) => virtual.findIndex((point) => point.editIndex === index);
  if (bendIndex !== undefined && points[bendIndex]) {
    return {
      points: editingPoints,
      point: points[bendIndex],
      index: aligned ? Math.max(0, mappedIndex(bendIndex + 1) - 1) : bendIndex,
      existing: true,
      ...(aligned ? { orthogonalRoute: editingRoute } : {}),
    };
  }
  const nearest = nearestRoutePoint(routeSegments(route, routing), position);
  if (!nearest) return undefined;
  let segmentIndex = nearest.segmentIndex;
  if (aligned) {
    const horizontal = same(route[segmentIndex].y, route[segmentIndex + 1].y);
    const start = Math.max(0, mappedIndex(segmentIndex)),
      end = mappedIndex(segmentIndex + 1);
    let distance = Infinity;
    for (let index = start; index < (end < 0 ? editingRoute.length - 1 : end); index++) {
      if (same(editingRoute[index].y, editingRoute[index + 1].y) !== horizontal) continue;
      const hit = nearestRoutePoint(
        routeSegments([editingRoute[index], editingRoute[index + 1]], false),
        nearest.point,
      );
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        segmentIndex = index;
      }
    }
    segmentIndex = Math.min(segmentIndex, editingRoute.length - 2);
  }
  return {
    points: editingPoints,
    point: nearest.point,
    index: Math.min(segmentIndex, editingPoints.length),
    existing: false,
    segment: aligned
      ? {
          route: editingRoute,
          index: segmentIndex,
          coordinate: same(editingRoute[segmentIndex].y, editingRoute[segmentIndex + 1].y)
            ? nearest.point.y
            : nearest.point.x,
        }
      : undefined,
  };
}

function moveSegment(
  { route, index }: NonNullable<BendDrag["segment"]>,
  offset: number,
  grid?: GridSettings,
): Point[] {
  const horizontal = same(route[index].y, route[index + 1].y);
  const axis = horizontal ? "y" : "x";
  const along = horizontal ? "x" : "y";
  let start = index;
  let end = index + 1;
  while (start > 0 && same(route[start - 1][axis], route[index][axis])) start--;
  while (end < route.length - 1 && same(route[end + 1][axis], route[index][axis])) end++;
  const shifted = route
    .slice(start, end + 1)
    .map((point) => ({ ...point, [axis]: point[axis] + offset }));
  if (start === 0) {
    const lead = {
      ...route[0],
      [along]: innerCoordinate(route[0][along], route[end][along], 0.25, grid),
    };
    shifted[0][along] = lead[along];
    shifted.unshift(route[0], lead);
  }
  if (end === route.length - 1) {
    const trail = {
      ...route[end],
      [along]: innerCoordinate(route[end][along], route[start][along], 0.25, grid),
    };
    shifted.at(-1)![along] = trail[along];
    shifted.push(trail, route[end]);
  }
  return [...route.slice(0, start), ...shifted, ...route.slice(end + 1)].slice(1, -1);
}

export function innerCoordinate(
  from: number,
  to: number,
  fraction: number,
  grid?: GridSettings,
): number {
  const coordinate = from * (1 - fraction) + to * fraction;
  if (!grid?.enabled) return coordinate;
  const first = (Math.floor(Math.min(from, to) / grid.size) + 1) * grid.size;
  const last = (Math.ceil(Math.max(from, to) / grid.size) - 1) * grid.size;
  return first <= last
    ? Math.max(first, Math.min(last, snapCoordinate(coordinate, grid)))
    : coordinate;
}

export function moveBend(drag: BendDrag, dx: number, dy: number, grid?: GridSettings): Point[] {
  return moveBendFrame(drag, { x: dx, y: dy }, grid).points;
}

interface BendMoveFrame {
  readonly points: Point[];
  readonly movingIndex?: number;
}

/** The moving index refers to the bends after snapping and orthogonal cleanup. */
export function moveBendFrame(drag: BendDrag, delta: Point, grid?: GridSettings): BendMoveFrame {
  if (drag.segment) {
    const { route, index } = drag.segment;
    const horizontal = same(route[index].y, route[index + 1].y);
    const coordinate = drag.segment.coordinate ?? (horizontal ? route[index].y : route[index].x);
    const travel = horizontal ? delta.y : delta.x;
    const snapped = snapCoordinate(coordinate + travel, grid);
    if (same(travel, 0) || same(snapped, coordinate)) return { points: drag.points };
    const offset = snapped - (horizontal ? route[index].y : route[index].x);
    return { points: moveSegment(drag.segment, offset, grid) };
  }
  const point = snapPoint({ x: drag.point.x + delta.x, y: drag.point.y + delta.y }, grid);
  if (drag.existing && point.x === drag.point.x && point.y === drag.point.y)
    return { points: drag.points, movingIndex: drag.index };
  if (drag.orthogonalRoute) {
    const route = drag.orthogonalRoute.map((item) => ({ ...item }));
    const index = drag.index + 1,
      previous = route[index - 1],
      current = route[index],
      next = route[index + 1];
    const incomingHorizontal = same(previous.y, current.y),
      outgoingHorizontal = same(current.y, next.y);
    route[index] = point;
    if (index > 1)
      route[index - 1] = incomingHorizontal
        ? { ...previous, y: point.y }
        : { ...previous, x: point.x };
    if (index < route.length - 2)
      route[index + 1] = outgoingHorizontal ? { ...next, y: point.y } : { ...next, x: point.x };
    if (index === route.length - 2)
      route.splice(
        index + 1,
        0,
        outgoingHorizontal ? { x: point.x, y: next.y } : { x: next.x, y: point.y },
      );
    const lead =
      index !== 1
        ? undefined
        : incomingHorizontal
          ? { x: point.x, y: previous.y }
          : { x: previous.x, y: point.y };
    if (lead) route.splice(1, 0, lead);
    let moving = point;
    const points = route
      .filter((item, position, original) => {
        const prior = original[position - 1];
        const keep = !prior || !same(item.x, prior.x) || !same(item.y, prior.y);
        // A coincident generated lead-in can still represent the moved bend.
        if (!keep && item === point && lead && prior === lead) moving = lead;
        return keep;
      })
      .slice(1, -1);
    const movingIndex = points.indexOf(moving);
    return movingIndex < 0 ? { points } : { points, movingIndex };
  }
  const points = drag.points.slice();
  points.splice(drag.index, drag.existing ? 1 : 0, point);
  return { points, movingIndex: points.indexOf(point) };
}

import {
  type Bounds,
  type DiagramView,
  DomainError,
  type ModelDocument,
  type Point,
  type Profile,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { projectView } from "../projections.js";

const protectedRoute = (edge: DiagramView["edges"][string]) =>
  edge.routeMode === "manual" || (edge.routeMode !== "auto" && !!edge.routingPoints?.length);
const sameBounds = (
  a: DiagramView["nodes"][string] | undefined,
  b: DiagramView["nodes"][string] | undefined,
) => !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
function crossesBody(a: Point, b: Point, body: Bounds): boolean {
  let low = 0,
    high = 1;
  const axes: readonly [number, number, number, number][] = [
    [a.x, b.x, body.x + 0.01, body.x + body.width - 0.01],
    [a.y, b.y, body.y + 0.01, body.y + body.height - 0.01],
  ];
  for (const [start, end, min, max] of axes) {
    const delta = end - start;
    if (Math.abs(delta) < 0.001) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const first = (min - start) / delta,
      last = (max - start) / delta;
    low = Math.max(low, Math.min(first, last));
    high = Math.min(high, Math.max(first, last));
    if (low >= high) return false;
  }
  return high > 0 && low < 1;
}

/** Route additions/retargeting and obstructed automatic paths; established valid/manual paths remain fixed. */
export async function routeAddedConnections(
  document: ModelDocument,
  profile: Profile,
  before: DiagramView,
  candidate: DiagramView,
): Promise<{ view: DiagramView; warnings: string[] }> {
  const view = structuredClone(candidate),
    staged = { ...document, views: { ...document.views, [view.id]: view } };
  const projection = projectView(staged, profile, view.id);
  const changed = new Set(
    Object.values(projection.edges)
      .filter((edge) => {
        const previous = before.edges[edge.id];
        return (
          !previous ||
          previous.sourceOccurrenceId !== edge.sourceOccurrenceId ||
          previous.targetOccurrenceId !== edge.targetOccurrenceId ||
          !sameBounds(before.nodes[edge.sourceOccurrenceId], view.nodes[edge.sourceOccurrenceId]) ||
          !sameBounds(before.nodes[edge.targetOccurrenceId], view.nodes[edge.targetOccurrenceId])
        );
      })
      .map((edge) => edge.id),
  );
  const invalidated: string[] = [];
  if (changed.size)
    for (const edge of Object.values(projection.edges)) {
      if (changed.has(edge.id) || protectedRoute(edge)) continue;
      const source = projection.nodes[edge.sourceOccurrenceId],
        target = projection.nodes[edge.targetOccurrenceId];
      if (!source || !target) continue;
      const points = [
        { x: source.x + source.width / 2, y: source.y + source.height / 2 },
        ...(edge.routingPoints ?? []),
        { x: target.x + target.width / 2, y: target.y + target.height / 2 },
      ];
      const obstructed = Object.values(projection.nodes).some(
        (node) =>
          node.id !== source.id &&
          node.id !== target.id &&
          points.slice(1).some((point, index) => crossesBody(points[index]!, point, node)),
      );
      if (obstructed) {
        changed.add(edge.id);
        invalidated.push(edge.id);
      }
    }
  for (const id of [...changed]) {
    const edge = view.edges[id]!;
    if (!protectedRoute(edge)) continue;
    for (const endpoint of [edge.sourceOccurrenceId, edge.targetOccurrenceId]) {
      const previous =
        before.nodes[endpoint] ??
        before.generation?.retired.nodes.find((value) => value.occurrence.id === endpoint)
          ?.occurrence;
      if (!sameBounds(previous, view.nodes[endpoint]))
        throw new DomainError(
          "VIEW_UPDATE_PROTECTED_ROUTE",
          "A restored manual connection needs its previous endpoint placement. Review an affected-area arrangement or restore its free space before applying.",
          [],
          409,
        );
    }
    changed.delete(id);
  }
  if (!changed.size) return { view: candidate, warnings: [] };
  // This temporary route policy is not persisted. It makes every unaffected path an obstacle to the existing router.
  for (const edge of Object.values(view.edges))
    if (!changed.has(edge.id)) edge.routeMode = "manual";
  const nodeIds = [
    ...new Set(
      [...changed].flatMap((id) => [
        view.edges[id]!.sourceOccurrenceId,
        view.edges[id]!.targetOccurrenceId,
      ]),
    ),
  ];
  const { planSchematicLayout } = await import("../schematic-layout.js");
  const plan = await planSchematicLayout(staged, profile, view.id, {
    operation: "route-only",
    arrangement: "banded",
    direction: view.layout?.direction ?? "right",
    spacing: Math.max(24, view.layout?.spacing ?? 72),
    caption: view.layout?.caption ?? "type",
    respectPins: true,
    preserveManualRoutes: true,
    nodeIds,
  });
  if (plan.stats.failedEdges)
    throw new DomainError(
      "VIEW_UPDATE_ROUTING",
      "Some new connections have no clear route around the protected contents. Review the affected area or rebuild its layout before applying.",
      plan.warnings.slice(0, 20).map((message) => ({
        code: "VIEW_UPDATE_ROUTING",
        message,
        severity: "error" as const,
        elementIds: [view.id, ...changed],
      })),
      409,
    );
  const edges = Object.fromEntries(
    plan.operations.flatMap((operation) =>
      operation.kind === "updateViewLayout"
        ? Object.entries(operation.edges ?? {}).filter(([id]) => changed.has(id))
        : [],
    ),
  );
  if (!Object.keys(edges).length) return { view: candidate, warnings: plan.warnings };
  const result = applyOperations(
    { ...document, views: { ...document.views, [view.id]: candidate } },
    profile,
    [{ kind: "updateViewLayout", viewId: view.id, edges }],
  );
  return {
    view: result.views[view.id]!,
    warnings: [
      ...plan.warnings,
      ...(invalidated.length
        ? [
            `${invalidated.length} automatic connection${invalidated.length === 1 ? "" : "s"} crossed visible nodes and was rerouted with the additions.`,
          ]
        : []),
    ],
  };
}

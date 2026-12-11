import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
import {
  compareLayoutIds,
  graphRanks,
  type LayoutArc,
  layoutItem,
  layoutValue,
} from "../../../typed-layout/graph.js";
import { nativeSafeEdge, safeEdge, safeKind } from "./shared.js";

export const safeOrganizationKinds = new Set([
  "enterprise",
  "portfolio",
  "valueStream",
  "developmentValueStream",
  "operationalValueStream",
  "art",
  "solutionTrain",
]);

/** Center recorded organization parents on their visible descendant team lanes. */
export function organizationPlacement(
  context: TypedLayoutContext,
  teams: readonly string[],
): {
  columns: Map<string, number>;
  rows: Map<string, number>;
  teamColumn: number;
  warnings: string[];
} {
  const nodes = new Map(context.nodes.map((node) => [node.id, node]));
  const eligible = context.nodes.filter(
    (node) => safeOrganizationKinds.has(safeKind(node) ?? "") || safeKind(node) === "agileTeam",
  );
  const ids = [...new Set(eligible.map((node) => node.entity.id))].sort(compareLayoutIds),
    known = new Set(ids),
    arcs: LayoutArc[] = [];
  for (const edge of context.edges) {
    const source = nodes.get(edge.source),
      target = nodes.get(edge.target);
    if (!source || !target || !known.has(source.entity.id) || !known.has(target.entity.id))
      continue;
    if (safeEdge(edge, "organizes"))
      arcs.push({ source: source.entity.id, target: target.entity.id });
    if (
      nativeSafeEdge(
        edge,
        "rel-safe_value_stream-portfolio",
        "rel-safe_art-valueStream",
        "rel-safe_team-art",
      )
    )
      arcs.push({ source: target.entity.id, target: source.entity.id });
  }
  const { ranks, cycles } = graphRanks(ids, arcs),
    groupOf = new Map(ids.map((id) => [id, id]));
  for (const cycle of cycles) for (const id of cycle) groupOf.set(id, layoutItem(cycle, 0));
  const groups = [...new Set(groupOf.values())],
    parents = new Map(groups.map((id) => [id, new Set<string>()]));
  const extents = new Map(
    groups.map((id) => [
      id,
      { minimum: Number.POSITIVE_INFINITY, maximum: Number.NEGATIVE_INFINITY },
    ]),
  );
  teams.forEach((id, row) => {
    const group = groupOf.get(id);
    if (!group) return;
    const extent = layoutValue(extents, group);
    extent.minimum = Math.min(extent.minimum, row);
    extent.maximum = Math.max(extent.maximum, row);
  });
  for (const arc of arcs) {
    const source = layoutValue(groupOf, arc.source),
      target = layoutValue(groupOf, arc.target);
    if (source !== target) layoutValue(parents, target).add(source);
  }
  // SCC condensation ranks are monotone, so each component needs only one propagation pass.
  for (const group of groups.sort(
    (a, b) => layoutValue(ranks, b) - layoutValue(ranks, a) || compareLayoutIds(a, b),
  )) {
    const extent = layoutValue(extents, group);
    for (const parent of layoutValue(parents, group)) {
      const enclosing = layoutValue(extents, parent);
      enclosing.minimum = Math.min(enclosing.minimum, extent.minimum);
      enclosing.maximum = Math.max(enclosing.maximum, extent.maximum);
    }
  }
  const columns = new Map<string, number>(),
    rows = new Map<string, number>();
  let depth = -1;
  for (const node of eligible) {
    if (!safeOrganizationKinds.has(safeKind(node) ?? "")) continue;
    const rank = layoutValue(ranks, node.entity.id),
      extent = layoutValue(extents, layoutValue(groupOf, node.entity.id));
    columns.set(node.id, rank);
    rows.set(
      node.id,
      Number.isFinite(extent.minimum) ? Math.floor((extent.minimum + extent.maximum) / 2) : -1,
    );
    depth = Math.max(depth, rank);
  }
  return {
    columns,
    rows,
    teamColumn: depth + 1,
    warnings: cycles.length
      ? [
          "Cyclic delivery organization links share a column; no organizational parent was invented.",
        ]
      : [],
  };
}

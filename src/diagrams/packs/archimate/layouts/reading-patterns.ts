import type { TypedLayoutContext, TypedViewLayout } from "../../../typed-layout/contracts.js";
import {
  compareLayoutIds,
  graphRanks,
  type LayoutArc,
  layoutValue,
} from "../../../typed-layout/graph.js";
import {
  alignedBandCells,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  explicitDomains,
  informationKinds,
} from "./shared.js";

const common = {
  systemId: "archimate4",
  version: 1,
  explicitOnly: true,
  documentation: archimateLayoutSources,
} as const;
const dependencyViews = ["service-realization", "application-usage", "technology-usage"];
const reverse = ({ source, target }: LayoutArc): LayoutArc => ({ source: target, target: source });

/** Arcs are rank constraints only. Semantic endpoints and visible arrows never change. */
function ranked(context: TypedLayoutContext, arcs: LayoutArc[]) {
  const { ranks, cycles } = graphRanks(
    context.nodes.map((n) => n.id),
    arcs,
  );
  const warnings = cycles.length
    ? ["Circular dependencies share a level. Review the cycle before rearranging."]
    : [];
  if (!arcs.length && context.nodes.length > 1)
    warnings.push("No defining relationships are visible. No order was inferred from names.");
  return { ranks, warnings };
}

export const informationHierarchy: TypedViewLayout = {
  ...common,
  id: "archimate.information-hierarchy",
  label: "Information structure",
  description: "Place wholes above parts and general concepts above specializations.",
  viewTypes: ["business", "application", "technology"],
  defaultDirection: "down",
  layerAxis: "row",
  arrange(context) {
    const arcs = context.edges
      .filter((e) => archimateEdge(e, "composition", "aggregation", "specialization"))
      .map((e) => (archimateEdge(e, "specialization") ? reverse(e) : e));
    const { ranks, warnings } = ranked(context, arcs);
    return {
      cells: alignedBandCells(context, (n) => layoutValue(ranks, n.id), "down", arcs),
      warnings,
    };
  },
};

export const motivationUp: TypedViewLayout = {
  ...common,
  id: "archimate.motivation-up",
  label: "Influences toward goals",
  description:
    "Read influence and realization upward toward intended results. Associations do not imply causation.",
  viewTypes: ["motivation"],
  defaultDirection: "up",
  layerAxis: "row",
  arrange(context) {
    const arcs = context.edges
      .filter((e) => archimateEdge(e, "influence", "realization"))
      .map(reverse);
    const { ranks, warnings } = ranked(context, arcs);
    const depth = Math.max(0, ...ranks.values());
    const linked = new Set(arcs.flatMap((a) => [a.source, a.target]));
    const cells = alignedBandCells(
      context,
      (n) => {
        if (linked.has(n.id)) return layoutValue(ranks, n.id);
        const kind = archimateKind(n);
        if (kind === "goal" || kind === "outcome") return 0;
        if (kind === "driver" || kind === "stakeholder") return depth + 2;
        return depth + 1;
      },
      "down",
      arcs,
    );
    return { cells, warnings };
  },
};

export const consumerStack: TypedViewLayout = {
  ...common,
  id: "archimate.consumer-stack",
  label: "Consumers above providers",
  description:
    "Read down from supported behavior to exposed services, internal behavior and providers. Keep accessed information beside its users.",
  viewTypes: dependencyViews,
  defaultDirection: "down",
  layerAxis: "row",
  arrange(context) {
    const domains = explicitDomains(context);
    const arcs = context.edges
      .filter((e) => archimateEdge(e, "serving", "realization", "assignment"))
      .map((e) => {
        const evidence = domains.get(e.source);
        return archimateEdge(e, "assignment") && evidence?.size === 1 && evidence.has("business")
          ? e
          : reverse(e);
      });
    const { ranks, warnings } = ranked(context, arcs);
    const passive = new Set(
      context.nodes.filter((n) => informationKinds.has(archimateKind(n) ?? "")).map((n) => n.id),
    );
    const constrained = new Set(arcs.flatMap((a) => [a.source, a.target]));
    const side = new Set<string>();
    for (const edge of context.edges) {
      if (
        !archimateEdge(edge, "access") ||
        !passive.has(edge.target) ||
        constrained.has(edge.target)
      )
        continue;
      ranks.set(
        edge.target,
        Math.max(layoutValue(ranks, edge.target), layoutValue(ranks, edge.source)),
      );
      side.add(edge.target);
    }
    const cells = alignedBandCells(context, (n) => layoutValue(ranks, n.id), "down", arcs);
    for (const cell of cells) if (side.has(cell.id)) cell.column += cells.length;
    return { cells, warnings };
  },
};

export const traceability: TypedViewLayout = {
  ...common,
  id: "archimate.traceability",
  label: "Traceability columns",
  description:
    "Read realization and serving upward. Keep independent threads in separate columns; branch within a thread when evidence is shared.",
  viewTypes: dependencyViews,
  defaultDirection: "up",
  arrange(context) {
    const arcs = context.edges
      .filter((e) => archimateEdge(e, "serving", "realization"))
      .map(reverse);
    const { ranks, warnings } = ranked(context, arcs);
    const neighbors = new Map(context.nodes.map((n) => [n.id, new Set<string>()]));
    for (const { source, target } of arcs) {
      neighbors.get(source)?.add(target);
      neighbors.get(target)?.add(source);
    }
    const cells = alignedBandCells(context, (n) => layoutValue(ranks, n.id), "down", arcs);
    const thread = new Map<string, number>();
    for (const id of [...neighbors.keys()].sort(compareLayoutIds)) {
      if (thread.has(id)) continue;
      const pending = new Set([id]),
        index = thread.size;
      for (const current of pending) {
        thread.set(current, index);
        for (const neighbor of layoutValue(neighbors, current)) pending.add(neighbor);
      }
    }
    // Reserve a contiguous set of columns per connected component. A singleton
    // rank stays aligned even when another thread starts or finishes beside it.
    const slots = new Map<string, number>();
    for (const cell of [...cells].sort((a, b) => a.column - b.column)) {
      const start = layoutValue(thread, cell.id),
        key = `${start}:${cell.row}`;
      const offset = slots.get(key) ?? 0;
      cell.column = start + offset;
      slots.set(key, offset + 1);
    }
    return { cells, warnings };
  },
};

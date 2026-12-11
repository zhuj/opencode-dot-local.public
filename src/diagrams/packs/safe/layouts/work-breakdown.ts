import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import { alignedBandCells } from "./ordering.js";
import {
  nativeParentArcs,
  nativeSafeEdge,
  safeEdge,
  safeLayoutSources,
  workViews,
} from "./shared.js";

export const safeWorkBreakdown: TypedViewLayout = {
  id: "safe.work-breakdown",
  version: 2,
  systemId: "safe",
  label: "Work decomposition hierarchy",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Rank explicit backlog membership and work decomposition from roots to children. Dependencies remain cross-links and never become inferred parentage.",
  viewTypes: [
    ...workViews,
    "planning",
    "essential-configuration",
    "large-solution-configuration",
    "portfolio-configuration",
    "full-configuration",
  ],
  documentation: safeLayoutSources,
  arrange(context) {
    const arcs = context.edges
      .filter(
        (edge) =>
          safeEdge(edge, "decomposesInto", "managesBacklog", "tracks", "includes") ||
          nativeSafeEdge(edge, "rel-safe_capability-features"),
      )
      .map(({ source, target }) => ({ source, target }));
    arcs.push(...nativeParentArcs(context, ["rel-safe_objective-parent"]));
    for (const edge of context.edges)
      if (
        ["progress", "dot-local"].includes(edge.systemId) &&
        edge.typeId === "rel-work_item-parent"
      )
        arcs.push({ source: edge.target, target: edge.source });
    const { ranks, cycles } = graphRanks(
      context.nodes.map((node) => node.id),
      arcs,
    );
    return {
      cells: alignedBandCells(context, (node) => layoutValue(ranks, node.id), "down", arcs),
      ...(cycles.length
        ? {
            warnings: [
              `${cycles.length} cyclic relationship group(s) share a rank; the stored relationships are unchanged.`,
            ],
          }
        : {}),
    };
  },
};

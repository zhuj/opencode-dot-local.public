import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  activeKinds,
  alignedMatrixCells,
  alignedTracks,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  attachedColumns,
  behaviorKinds,
  flexibleLinks,
  informationKinds,
} from "./shared.js";

export const archimateProcessSpine: TypedViewLayout = {
  id: "archimate.process-spine",
  version: 2,
  systemId: "archimate4",
  label: "Event and process spine with context",
  defaultDirection: "right",
  description:
    "Rank the explicit Triggering chain, keep branches and cycles visible, and align performers above and accessed information/services below. Flow and Association do not invent process order.",
  viewTypes: ["process", "business", "application", "technology", "application-usage"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const spine = context.nodes.filter((node) => behaviorKinds.has(archimateKind(node) ?? ""));
    const ids = new Set(spine.map((node) => node.id));
    const arcs = context.edges.filter(
      (edge) => archimateEdge(edge, "triggering") && ids.has(edge.source) && ids.has(edge.target),
    );
    const { ranks, cycles } = graphRanks([...ids], arcs),
      order = alignedTracks([...ids], ranks, arcs, { flexible: flexibleLinks(context.edges) });
    const lastColumn = Math.max(0, ...ranks.values()),
      lastRow = Math.max(0, ...order.values());
    // A parallel chain and its mirror have the same adjacency. Keep the one
    // closest to the existing cross-axis order to avoid swapping route endpoints.
    if (!arcs.length && lastRow && context.visibleDirection) {
      const d = context.visibleDirection;
      const score = spine.reduce((sum, { id, occurrence: { x, y } }) => {
        const cross = d === "right" ? y : d === "down" ? -x : d === "left" ? -y : x;
        return sum + cross * (2 * layoutValue(order, id) - lastRow);
      }, 0);
      if (score < 0) for (const [id, row] of order) order.set(id, lastRow - row);
    }
    const columns = attachedColumns(
      context,
      ranks,
      (edge) =>
        archimateEdge(
          edge,
          "assignment",
          "realization",
          "serving",
          "access",
          "composition",
          "aggregation",
        ),
      lastColumn + 1,
    );
    return {
      alignOrderSlots: true,
      cells: alignedMatrixCells(
        context,
        (node) => layoutValue(columns, node.id),
        (node) => {
          const kind = archimateKind(node);
          return ids.has(node.id)
            ? layoutValue(order, node.id)
            : activeKinds.has(kind ?? "")
              ? -2
              : kind === "role"
                ? -1
                : informationKinds.has(kind ?? "")
                  ? lastRow + 1
                  : kind === "service"
                    ? lastRow + 2
                    : lastRow + 3;
        },
      ),
      warnings: [
        ...(cycles.length
          ? [`${cycles.length} cyclic Triggering group(s) share a process rank.`]
          : []),
        ...(!arcs.length && spine.length > 1
          ? ["No visible Triggering sequence connects these behaviors; they remain parallel."]
          : []),
      ],
    };
  },
};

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
} from "./shared.js";

export const archimateImplementation: TypedViewLayout = {
  id: "archimate.implementation",
  version: 2,
  systemId: "archimate4",
  label: "Implementation sequence and deliverables",
  defaultDirection: "right",
  description:
    "Align explicit work-package, event, behavior, junction and plateau Triggering, with performers above and deliverables beside realizing work. Unsequenced plateaus follow recorded realization context; names never establish dates or transitions.",
  viewTypes: ["implementation"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const triggered = new Set(
      context.edges
        .filter((edge) => archimateEdge(edge, "triggering"))
        .flatMap((edge) => [edge.source, edge.target]),
    );
    const sequence = context.nodes.filter(
      (node) =>
        archimateKind(node) === "workPackage" ||
        behaviorKinds.has(archimateKind(node) ?? "") ||
        (archimateKind(node) === "plateau" && triggered.has(node.id)),
    );
    const ids = new Set(sequence.map((node) => node.id));
    const arcs = context.edges.filter(
      (edge) => archimateEdge(edge, "triggering") && ids.has(edge.source) && ids.has(edge.target),
    );
    const { ranks, cycles } = graphRanks([...ids], arcs),
      order = alignedTracks([...ids], ranks, arcs, { flexible: flexibleLinks(context.edges) });
    const end = Math.max(0, ...ranks.values()) + 1,
      rows = Math.max(0, ...order.values()) + 1;
    const columns = attachedColumns(
      context,
      ranks,
      (edge) =>
        archimateEdge(edge, "realization", "access", "assignment", "composition", "aggregation"),
      end,
    );
    for (const node of context.nodes)
      if (archimateKind(node) === "plateau" && columns.get(node.id) === end)
        columns.set(node.id, 0);
    return {
      alignOrderSlots: true,
      cells: alignedMatrixCells(
        context,
        (node) => layoutValue(columns, node.id),
        (node) =>
          ids.has(node.id)
            ? layoutValue(order, node.id)
            : activeKinds.has(archimateKind(node) ?? "")
              ? -2
              : archimateKind(node) === "role"
                ? -1
                : archimateKind(node) === "deliverable"
                  ? rows
                  : rows + 1,
      ),
      warnings: [
        ...(cycles.length
          ? ["Cyclic implementation Triggering shares a stage; the sequence needs review."]
          : []),
        ...(!arcs.length && sequence.length > 1
          ? ["No explicit Triggering sequence is visible; work and behavior remain parallel."]
          : []),
      ],
    };
  },
};

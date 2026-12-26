import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  alignedBandCells,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
} from "./shared.js";

export const archimateMotivation: TypedViewLayout = {
  id: "archimate.motivation",
  version: 2,
  systemId: "archimate4",
  label: "Motivation and requirement map",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Separate stakeholders/drivers, assessments, intended results and guiding requirements, preserving explicit same-type decomposition. Influence remains influence rather than inferred causality.",
  viewTypes: ["motivation"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const arcs = context.edges.filter(
      (edge) =>
        archimateEdge(edge, "composition", "aggregation") &&
        archimateKind(nodes.get(edge.source)) === archimateKind(nodes.get(edge.target)),
    );
    const { ranks, cycles } = graphRanks(
        context.nodes.map((node) => node.id),
        arcs,
      ),
      stride = Math.max(0, ...ranks.values()) + 1;
    return {
      cells: alignedBandCells(
        context,
        (node) => {
          const kind = archimateKind(node);
          const band = ["stakeholder", "driver"].includes(kind ?? "")
            ? 0
            : kind === "assessment"
              ? 1
              : ["goal", "outcome"].includes(kind ?? "")
                ? 2
                : ["principle", "requirement"].includes(kind ?? "")
                  ? 3
                  : ["meaning", "value"].includes(kind ?? "")
                    ? 4
                    : 5;
          return band * stride + layoutValue(ranks, node.id);
        },
        "down",
      ),
      ...(cycles.length
        ? {
            warnings: [
              "Cyclic motivation decomposition shares a level; influence links are retained as authored.",
            ],
          }
        : {}),
    };
  },
};

import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  activeKinds,
  alignedBandCells,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  behaviorKinds,
} from "./shared.js";

export const archimateCapabilityMap: TypedViewLayout = {
  id: "archimate.capability-map",
  version: 2,
  systemId: "archimate4",
  label: "Capability hierarchy and realization",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Keep explicit capability, value-stream and course-of-action decomposition together, with strategic direction above and assigned resources and realizing behavior below. Resource assignment and behavior realization retain distinct rows and related branches stay aligned.",
  viewTypes: ["capability-realization", "strategy"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const ids = context.nodes
      .filter((node) =>
        ["capability", "courseOfAction", "valueStream"].includes(archimateKind(node) ?? ""),
      )
      .map((node) => node.id);
    const arcs = context.edges.filter(
      (edge) =>
        archimateEdge(edge, "composition", "aggregation") &&
        archimateKind(nodes.get(edge.source)) === archimateKind(nodes.get(edge.target)),
    );
    const { ranks, cycles } = graphRanks(ids, arcs),
      depthFor = (kind: string) =>
        Math.max(
          0,
          ...context.nodes
            .filter((node) => archimateKind(node) === kind)
            .map((node) => ranks.get(node.id) ?? 0),
        ),
      depth = depthFor("capability"),
      valueDepth = depthFor("valueStream"),
      courseDepth = depthFor("courseOfAction");
    return {
      cells: alignedBandCells(
        context,
        (node) => {
          const kind = archimateKind(node);
          return ["courseOfAction", "outcome", "goal"].includes(kind ?? "")
            ? -valueDepth - courseDepth - 2 + (ranks.get(node.id) ?? 0)
            : kind === "valueStream"
              ? -valueDepth - 1 + layoutValue(ranks, node.id)
              : kind === "capability"
                ? layoutValue(ranks, node.id)
                : kind === "resource"
                  ? depth + 1
                  : behaviorKinds.has(kind ?? "") || kind === "service"
                    ? depth + 2
                    : activeKinds.has(kind ?? "") || kind === "role"
                      ? depth + 3
                      : depth + 4;
        },
        "down",
      ),
      ...(cycles.length
        ? {
            warnings: [
              "Cyclic strategic/capability decomposition shares a level; no hierarchy edges were changed.",
            ],
          }
        : {}),
    };
  },
};

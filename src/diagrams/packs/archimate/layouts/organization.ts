import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  alignedBandCells,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  behaviorKinds,
  informationKinds,
} from "./shared.js";

export const archimateOrganization: TypedViewLayout = {
  id: "archimate.organization",
  version: 2,
  systemId: "archimate4",
  label: "Organization and responsibility hierarchy",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Place explicit organizational containers above their parts, then allocated roles and responsibilities with their realized services and accessed information. Independent structures keep separate tracks; Associations never imply ownership.",
  viewTypes: ["organization", "business"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const containers = new Set(["businessActor", "collaboration", "grouping", "location", "role"]);
    const arcs = context.edges.filter((edge) => {
      const source = archimateKind(nodes.get(edge.source)),
        target = archimateKind(nodes.get(edge.target));
      return (
        (archimateEdge(edge, "composition", "aggregation") && containers.has(source ?? "")) ||
        (archimateEdge(edge, "assignment") &&
          ((source === "businessActor" && target === "role") ||
            (source === "collaboration" && target === "role") ||
            (source === "role" && (target === "role" || behaviorKinds.has(target ?? ""))) ||
            (source === "businessInterface" && target === "service"))) ||
        (archimateEdge(edge, "realization") &&
          behaviorKinds.has(source ?? "") &&
          target === "service") ||
        (archimateEdge(edge, "access") &&
          behaviorKinds.has(source ?? "") &&
          informationKinds.has(target ?? ""))
      );
    });
    const { ranks, cycles } = graphRanks(
      context.nodes.map((node) => node.id),
      arcs,
    );
    return {
      cells: alignedBandCells(context, (node) => layoutValue(ranks, node.id), "down"),
      ...(cycles.length
        ? {
            warnings: [
              `${cycles.length} cyclic organizational or responsibility group(s) share a rank; stored relationships are unchanged.`,
            ],
          }
        : {}),
    };
  },
};

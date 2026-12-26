import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  alignedMatrixCells,
  alignedTracks,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  attachedColumns,
  flexibleLinks,
  informationKinds,
} from "./shared.js";

export const archimateApplicationCooperation: TypedViewLayout = {
  id: "archimate.application-cooperation",
  version: 2,
  systemId: "archimate4",
  label: "Application providers and consumers",
  defaultDirection: "right",
  description:
    "Orient explicit allocation, realization, service provision and behavioral Flow/Triggering from providers toward consumers. Independent chains stay aligned, cyclic cooperation remains a peer group, and accessed data follows its actual neighbors.",
  viewTypes: ["application-cooperation", "application", "application-usage"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const ids = new Set(
      context.nodes
        .filter(
          (node) =>
            !informationKinds.has(archimateKind(node) ?? "") &&
            !["location", "grouping"].includes(archimateKind(node) ?? ""),
        )
        .map((node) => node.id),
    );
    const arcs = context.edges.filter(
      (edge) =>
        ids.has(edge.source) &&
        ids.has(edge.target) &&
        (archimateEdge(edge, "assignment", "realization", "serving", "flow", "triggering") ||
          (archimateEdge(edge, "composition", "aggregation") &&
            ["applicationComponent", "applicationInterface"].includes(
              archimateKind(nodes.get(edge.source)) ?? "",
            ))),
    );
    const { ranks, cycles } = graphRanks([...ids], arcs),
      tracks = alignedTracks([...ids], ranks, arcs, { flexible: flexibleLinks(context.edges) });
    const row = Math.max(-1, ...tracks.values()) + 1;
    const columns = attachedColumns(
      context,
      ranks,
      (edge) =>
        archimateEdge(
          edge,
          "access",
          "assignment",
          "realization",
          "composition",
          "aggregation",
          "serving",
        ),
      Math.max(0, ...ranks.values()) + 1,
    );
    return {
      alignOrderSlots: true,
      cells: alignedMatrixCells(
        context,
        (node) => layoutValue(columns, node.id),
        (node) =>
          tracks.has(node.id)
            ? layoutValue(tracks, node.id)
            : informationKinds.has(archimateKind(node) ?? "")
              ? row
              : row + 1,
      ),
      ...(cycles.length
        ? {
            warnings: [
              `${cycles.length} cyclic cooperation group(s) share a rank; service provision and transfer directions remain authored.`,
            ],
          }
        : {}),
    };
  },
};

import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import {
  alignedBandCells,
  archimateEdge,
  archimateKind,
  archimateLayoutSources,
  attachedColumns,
  explicitDomains,
} from "./shared.js";

export const archimateDeployment: TypedViewLayout = {
  id: "archimate.deployment",
  version: 2,
  systemId: "archimate4",
  label: "Application, artifact and runtime stack",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Align logical applications, implementation artifacts, hosting software/devices and runtime context, retaining explicit same-type decomposition. Common behavior stays beside recorded allocation; shared or absent allocation stays separate. Typed bands never infer deployments.",
  viewTypes: ["deployment", "technology-usage", "technology"],
  documentation: archimateLayoutSources,
  arrange(context) {
    const base = new Map<string, number>(),
      domains = explicitDomains(context);
    for (const node of context.nodes) {
      const kind = archimateKind(node);
      if (["applicationComponent", "applicationInterface", "dataObject"].includes(kind ?? ""))
        base.set(node.id, 0);
      else if (kind === "artifact") base.set(node.id, 1);
      else if (kind === "systemSoftware") base.set(node.id, 2);
      else if (["device", "equipment"].includes(kind ?? "")) base.set(node.id, 3);
      else if (["node", "facility"].includes(kind ?? "")) base.set(node.id, 4);
      else if (
        ["communicationNetwork", "distributionNetwork", "path", "technologyInterface"].includes(
          kind ?? "",
        )
      )
        base.set(node.id, 5);
    }
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const decomposition = context.edges.filter(
      (edge) =>
        archimateEdge(edge, "composition", "aggregation") &&
        base.has(edge.source) &&
        base.has(edge.target) &&
        archimateKind(nodes.get(edge.source)) === archimateKind(nodes.get(edge.target)),
    );
    const { ranks, cycles } = graphRanks([...base.keys()], decomposition),
      stride = Math.max(0, ...ranks.values()) + 1;
    const tiers = new Map(
      [...base].map(([id, tier]) => [id, tier * stride + (ranks.get(id) ?? 0)]),
    );
    const attached = attachedColumns(
      context,
      tiers,
      (edge) => archimateEdge(edge, "assignment", "realization"),
      6 * stride,
    );
    const shared = context.nodes.filter(
      (node) => !base.has(node.id) && layoutValue(domains, node.id).size !== 1,
    ).length;
    return {
      cells: alignedBandCells(
        context,
        (node) =>
          tiers.get(node.id) ??
          (layoutValue(domains, node.id).size === 1 ? layoutValue(attached, node.id) : 6 * stride),
        "down",
      ),
      warnings: [
        ...(cycles.length
          ? ["Cyclic runtime/application decomposition shares a tier; no containment is inferred."]
          : []),
        ...(shared
          ? [
              `${shared} context occurrence(s) have no unique visible allocation and remain separate from runtime tiers.`,
            ]
          : []),
      ],
    };
  },
};

import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { layoutItem, layoutValue } from "../../../typed-layout/graph.js";
import {
  activeKinds,
  alignedMatrixCells,
  archimateKind,
  archimateLayoutSources,
  behaviorKinds,
  explicitDomains,
  informationKinds,
} from "./shared.js";

export const archimateRealizationLayers: TypedViewLayout = {
  id: "archimate.realization-layers",
  version: 2,
  systemId: "archimate4",
  label: "Allocation and service realization layers",
  defaultDirection: "down",
  description:
    "Separate business, application and technology allocation while aligning structure, roles, behavior, services and information. Common or multiply allocated behavior stays in a shared band.",
  viewTypes: [
    "service-realization",
    "application-usage",
    "technology-usage",
    "application",
    "technology",
    "business",
  ],
  documentation: archimateLayoutSources,
  arrange(context) {
    const domains = explicitDomains(context),
      shared = context.nodes.filter(
        (node) =>
          ["role", "process", "function", "event", "service"].includes(archimateKind(node) ?? "") &&
          layoutValue(domains, node.id).size !== 1,
      ).length;
    return {
      alignOrderSlots: true,
      cells: alignedMatrixCells(
        context,
        (node) => {
          const kind = archimateKind(node);
          return activeKinds.has(kind ?? "") || kind?.endsWith("Interface")
            ? 0
            : kind === "role"
              ? 1
              : behaviorKinds.has(kind ?? "")
                ? 2
                : kind === "service"
                  ? 3
                  : informationKinds.has(kind ?? "")
                    ? 4
                    : 5;
        },
        (node) => {
          const domainsForNode = layoutValue(domains, node.id);
          return domainsForNode.size === 1
            ? ["business", "application", "technology"].indexOf(layoutItem([...domainsForNode], 0))
            : 3;
        },
      ),
      ...(shared
        ? {
            warnings: [
              `${shared} Common behavior/role/service occurrence(s) have no unique visible allocation and remain in the shared band.`,
            ],
          }
        : {}),
    };
  },
};

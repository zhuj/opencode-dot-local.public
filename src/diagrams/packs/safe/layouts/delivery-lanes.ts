import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import { alignedMatrixCells } from "./ordering.js";
import { organizationPlacement } from "./organization-placement.js";
import {
  deliveryViews,
  laneRow,
  nativeSafeEdge,
  ownershipWarnings,
  safeEdge,
  safeKind,
  safeLayoutSources,
  safeWorkKinds,
  teamOwnership,
} from "./shared.js";

export const safeDeliveryLanes: TypedViewLayout = {
  id: "safe.delivery-lanes",
  version: 2,
  systemId: "safe",
  label: "Delivery organization and team lanes",
  defaultDirection: "right",
  description:
    "Align explicit organization and team lanes with backlogs, recorded work decomposition and outcomes. Related cards keep straight tracks; shared and unassigned work retain distinct lanes.",
  viewTypes: [...new Set([...deliveryViews, "work", "planning", "team-and-technical-agility"])],
  documentation: safeLayoutSources,
  arrange(context) {
    const { owners, teams } = teamOwnership(context);
    const organization = organizationPlacement(context, teams);
    const work = context.nodes.filter((node) => safeWorkKinds.has(safeKind(node) ?? ""));
    const hierarchy = context.edges.filter(
      (edge) =>
        safeEdge(edge, "decomposesInto") ||
        nativeSafeEdge(
          edge,
          "rel-safe_capability-features",
          "rel-safe_assignment-feature",
          "rel-safe_assignment-workItem",
        ),
    );
    const { ranks, cycles } = graphRanks(
      work.map((node) => node.id),
      hierarchy,
    );
    const workDepth = Math.max(0, ...ranks.values()),
      workColumn = organization.teamColumn + 2;
    const column = (kind: string | undefined, id: string) =>
      organization.columns.has(id)
        ? layoutValue(organization.columns, id)
        : kind === "agileTeam"
          ? organization.teamColumn
          : kind?.endsWith("Backlog") || kind === "teamQueue"
            ? organization.teamColumn + 1
            : safeWorkKinds.has(kind ?? "")
              ? workColumn + layoutValue(ranks, id)
              : [
                    "piObjective",
                    "iterationGoal",
                    "objective",
                    "portfolioOutcome",
                    "artOutcome",
                    "teamOutcome",
                    "piOutcome",
                    "keyResult",
                    "metric",
                  ].includes(kind ?? "")
                ? workColumn + workDepth + 1
                : workColumn + workDepth + 2;
    return {
      alignOrderSlots: true,
      cells: alignedMatrixCells(
        context,
        (node) => column(safeKind(node), node.id),
        (node) => organization.rows.get(node.id) ?? laneRow(owners, teams, node.id),
        context.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          weight: safeEdge(
            edge,
            "organizes",
            "managesBacklog",
            "tracks",
            "decomposesInto",
            "delivers",
            "contributesTo",
          )
            ? 3
            : 1,
        })),
      ),
      warnings: [
        ...organization.warnings,
        ...ownershipWarnings(owners, context.nodes),
        ...(cycles.length
          ? [
              "Cyclic work decomposition shares a column; dependency links do not establish a schedule.",
            ]
          : []),
      ],
    };
  },
};

import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import { alignedBandCells } from "./ordering.js";
import { governanceViews, safeEdge, safeKind, safeLayoutSources } from "./shared.js";

export const safeGovernance: TypedViewLayout = {
  id: "safe.governance",
  version: 2,
  systemId: "safe",
  label: "Governance, implementation and assurance",
  defaultDirection: "down",
  layerAxis: "row",
  description:
    "Place direction and policy above governed work, with review/evidence and risks in separate bands. Roles and supporting context remain visible without inferring accountability.",
  viewTypes: governanceViews,
  documentation: safeLayoutSources,
  arrange(context) {
    const band = (kind: string | undefined) =>
      !kind
        ? 5
        : [
              "enterprise",
              "portfolio",
              "aiGovernance",
              "leanGovernance",
              "operatingModel",
              "coreValue",
              "leanAgileMindset",
              "leanAgilePrinciple",
              "guidingCoalition",
            ].includes(kind)
          ? 0
          : [
                "embeddedPolicy",
                "budgetGuardrail",
                "nfr",
                "complianceRequirement",
                "definitionOfDone",
                "workAgreement",
                "referenceArchitecture",
                "implementationRoadmap",
                "learningPlan",
                "coachingPlan",
              ].includes(kind ?? "")
            ? 1
            : ["risk", "aiRisk"].includes(kind ?? "")
              ? 4
              : [
                    "aiEvaluation",
                    "humanReview",
                    "testCase",
                    "evidence",
                    "assessment",
                    "governanceDecision",
                    "metric",
                    "keyResult",
                  ].includes(kind ?? "")
                ? 3
                : [
                      "safeRole",
                      "aiValueArchitect",
                      "communityOfPractice",
                      "leanAgileCenterOfExcellence",
                    ].includes(kind ?? "")
                  ? 5
                  : 2;
    const categories = new Map(context.nodes.map((node) => [node.id, band(safeKind(node))]));
    const structural = context.edges.filter(
      (edge) =>
        safeEdge(edge, "organizes", "defines", "includes") &&
        categories.get(edge.source) === categories.get(edge.target),
    );
    const { ranks, cycles } = graphRanks(
      context.nodes.map((node) => node.id),
      structural,
    );
    const stride = 1 + Math.max(0, ...ranks.values());
    return {
      cells: alignedBandCells(
        context,
        (node) => layoutValue(categories, node.id) * stride + layoutValue(ranks, node.id),
        "down",
        context.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          weight: safeEdge(
            edge,
            "governs",
            "validates",
            "mitigates",
            "implements",
            "organizes",
            "defines",
            "includes",
          )
            ? 3
            : 1,
        })),
      ),
      ...(cycles.length
        ? {
            warnings: [
              "Cyclic organization or containment links share a level within their governance band.",
            ],
          }
        : {}),
    };
  },
};

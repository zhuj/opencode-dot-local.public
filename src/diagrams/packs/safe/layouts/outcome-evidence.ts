import type { TypedViewLayout } from "../../../typed-layout/contracts.js";
import { graphRanks, layoutValue } from "../../../typed-layout/graph.js";
import { alignedBandCells } from "./ordering.js";
import { safeOrganizationKinds } from "./organization-placement.js";
import { nativeParentArcs, outcomeViews, safeEdge, safeKind, safeLayoutSources } from "./shared.js";

export const safeOutcomeEvidence: TypedViewLayout = {
  id: "safe.outcome-evidence",
  version: 2,
  systemId: "safe",
  label: "Outcomes, learning and evidence",
  defaultDirection: "right",
  layerAxis: "column",
  description:
    "Align intent and outcome refinements with delivery or learning work and evidence. Pipeline stages use only explicit next-stage links. Feedback remains feedback; columns do not claim a mandatory lifecycle.",
  viewTypes: [...outcomeViews, "ai-native-big-picture", "lean-portfolio-management"],
  documentation: safeLayoutSources,
  arrange(context) {
    const refinement = [
      ...context.edges
        .filter((edge) => safeEdge(edge, "refinesOutcome"))
        .map(({ source, target }) => ({ source, target })),
      ...nativeParentArcs(context, ["rel-safe_objective-parent"]),
    ];
    const { ranks, cycles } = graphRanks(
      context.nodes.map((node) => node.id),
      refinement,
    );
    const outcomeDepth = Math.max(0, ...ranks.values());
    const stages = context.nodes.filter((node) =>
      ["deliveryPipelineStage", "aiPipelineStage"].includes(safeKind(node) ?? ""),
    );
    const stageHierarchy = graphRanks(
      stages.map((node) => node.id),
      context.edges.filter((edge) => safeEdge(edge, "nextStage")),
    );
    const workColumn = outcomeDepth + 3,
      evidenceColumn = workColumn + Math.max(0, ...stageHierarchy.ranks.values()) + 1;
    const kindBand = (kind: string | undefined, id: string) =>
      safeOrganizationKinds.has(kind ?? "") ||
      ["agileTeam", "customer", "persona"].includes(kind ?? "")
        ? -1
        : [
              "intent",
              "investmentStrategy",
              "portfolioStrategy",
              "productStrategy",
              "strategicTheme",
              "productVision",
              "portfolioVision",
              "investmentHorizon",
            ].includes(kind ?? "")
          ? 0
          : [
                "objective",
                "piObjective",
                "portfolioOutcome",
                "artOutcome",
                "piOutcome",
                "teamOutcome",
              ].includes(kind ?? "")
            ? 1 + layoutValue(ranks, id)
            : [
                  "hypothesis",
                  "specification",
                  "context",
                  "leanBusinessCase",
                  "roadmap",
                  "goToMarket",
                  "adoptionPlan",
                  "continuousDeliveryPipeline",
                  "aiInnovationPipeline",
                ].includes(kind ?? "")
              ? outcomeDepth + 2
              : stageHierarchy.ranks.has(id)
                ? workColumn + layoutValue(stageHierarchy.ranks, id)
                : [
                      "experiment",
                      "aiPrototype",
                      "minimumViableProduct",
                      "aiWorkflow",
                      "feature",
                      "story",
                      "enabler",
                      "workItem",
                      "product",
                      "solution",
                      "productInnovation",
                      "productDesign",
                      "designAlternative",
                      "marketingCampaign",
                      "release",
                    ].includes(kind ?? "")
                  ? workColumn
                  : [
                        "evidence",
                        "customerFeedback",
                        "customerResearch",
                        "aiEvaluation",
                        "humanReview",
                        "testCase",
                      ].includes(kind ?? "")
                    ? evidenceColumn
                    : [
                          "insight",
                          "keyResult",
                          "metric",
                          "realizedValue",
                          "roi",
                          "governanceDecision",
                        ].includes(kind ?? "")
                      ? evidenceColumn + 1
                      : evidenceColumn + 2;
    const warnings = [
      ...(cycles.length
        ? ["Cyclic outcome refinements share a level; review the authored hierarchy."]
        : []),
      ...(stageHierarchy.cycles.length
        ? [
            "Cyclic pipeline stage links share a column; stages without next-stage links have no inferred sequence.",
          ]
        : []),
    ];
    return {
      cells: alignedBandCells(
        context,
        (node) => kindBand(safeKind(node), node.id),
        "right",
        context.edges.map((edge) => ({
          source: edge.source,
          target: edge.target,
          weight: safeEdge(
            edge,
            "refinesOutcome",
            "frames",
            "testsHypothesis",
            "produces",
            "contributesTo",
            "realizes",
            "measuredBy",
            "nextStage",
          )
            ? 3
            : 1,
        })),
      ),
      ...(warnings.length ? { warnings } : {}),
    };
  },
};

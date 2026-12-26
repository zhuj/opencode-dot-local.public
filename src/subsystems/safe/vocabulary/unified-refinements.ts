import type { DocumentationLink, PropertySpec } from "../../base/notation.ts";
import { safeSource } from "../docs/catalog.ts";
import { cadenceSource, roleSource } from "../help/model-reading.ts";
import { safeCoreVocabulary } from "./legacy.ts";
import { safeSelect, safeText } from "./properties.ts";
import type { SafeNode } from "./types.ts";

const operatingModel = safeSelect(
  "Operating model",
  ["Core", "AI-Native"],
  "Use the same node to represent this delivery organization in either SAFe operating model.",
);
function extendedProperty(
  original: PropertySpec | undefined,
  additions: string[],
  description: string,
  links: DocumentationLink[],
): PropertySpec {
  if (original?.type !== "enum") throw new Error("Expected a legacy SAFe enum property");
  return {
    ...original,
    options: [...new Set([...(original.options ?? []), ...additions])],
    description,
    documentation: links,
  };
}

const legacyRole = safeCoreVocabulary.nodeTypes.find((type) => type.id === "safeRole");
const legacyEvent = safeCoreVocabulary.nodeTypes.find((type) => type.id === "safeEvent");

export const refinements: Readonly<Record<string, Partial<SafeNode>>> = {
  enterprise: {
    properties: {
      sector: safeSelect(
        "Sector",
        ["Commercial", "Government", "Nonprofit", "Other"],
        "The organization’s sector and operating context.",
      ),
    },
  },
  art: {
    description:
      "Long-lived team of Agile Teams that coordinates delivery within a development value stream. In the AI-Native operating model the train aligns around products, measurable outcomes, and shared AI practices.",
    properties: { operatingModel },
  },
  agileTeam: {
    description:
      "Cross-functional team that delivers value. In the AI-Native operating model teams combine human judgment and AI in continuous flow, using Align, Sense, and Respond activities.",
    properties: {
      operatingModel,
      topology: safeSelect(
        "Team topology",
        ["Stream-aligned", "Complicated subsystem", "Platform", "Enabling"],
        "How the team contributes to flow within the broader delivery organization.",
      ),
    },
    documentation: [
      safeSource(
        "Team Topologies at Scale",
        "organizing-agile-teams-and-arts-team-topologies-at-scale/",
      ),
    ],
  },
  developmentValueStream: {
    description:
      "Flow of work that develops and sustains products or solutions. Large solution delivery can link streams through nested or networked coordination.",
    properties: {
      pattern: safeSelect(
        "Large solution pattern",
        ["Nested", "Networked"],
        "Optional coordination pattern for a value stream contributing to a large solution.",
      ),
    },
    documentation: [
      safeSource(
        "Operating Value Streams for Large Solution Development",
        "operating-value-streams-for-large-solution-development/",
      ),
    ],
  },
  roadmap: {
    description:
      "Shared forecast of direction, desired outcomes, delivery, or milestones. An outcome-driven roadmap uses measurable intended effects to guide updates as evidence changes.",
    properties: {
      scope: safeSelect(
        "Scope",
        ["Portfolio", "Product", "Solution", "ART"],
        "Organizational or delivery scope of the roadmap.",
      ),
      approach: safeSelect(
        "Approach",
        ["Delivery", "Outcome-driven"],
        "Whether the roadmap emphasizes delivery forecasts or intended outcomes.",
      ),
    },
  },
  portfolioBacklog: {
    description:
      "Prioritized queue of portfolio epics. The Portfolio Kanban shows the broader flow and the decisions for moving epics through it.",
  },
  productVision: {
    description:
      "Customer-centered direction describing a desirable future for a product or solution. It guides roadmap and delivery decisions across operating models.",
    documentation: [
      safeSource("Product Management", "product-management/"),
      safeSource("Product Development Flow", "product-development-flow-discipline/"),
    ],
  },
  capability: {
    description:
      "Large-solution functionality that often spans multiple ARTs and is sized for delivery within a Planning Interval.",
    documentation: [safeSource("Features and Capabilities", "features-and-capabilities/")],
  },
  teamOutcome: {
    description:
      "The team's contribution to the ART's PI outcomes for the coming Planning Interval.",
    documentation: [safeSource("ART Outcomes", "ain-safe-art-outcomes")],
  },
  investmentStrategy: {
    properties: {
      investmentHypothesis: safeText(
        "Investment hypothesis",
        "Why this allocation is expected to advance the targeted outcomes.",
      ),
      costAssumptions: safeText(
        "Cost assumptions",
        "Assumptions about spending and capacity used for the investment decision.",
      ),
    },
  },
  hypothesis: {
    category: "Discovery and evidence",
    documentation: [
      safeSource(
        "Validating Investment Opportunities",
        "lean-portfolio-management-discipline/validating-investment-opportunities-competency/",
      ),
    ],
  },
  experiment: {
    category: "Discovery and evidence",
    documentation: [safeSource("Product Innovation", "product-innovation/")],
  },
  aiPrototype: {
    category: "Discovery and evidence",
    documentation: [safeSource("Design Thinking", "design-thinking/")],
  },
  evidence: { category: "Discovery and evidence" },
  insight: { category: "Discovery and evidence" },
  realizedValue: {
    category: "Objectives and measures",
    description:
      "Observed benefit to customers or the business, linked to the outputs and measurements that support the observation.",
  },
  roi: {
    category: "Objectives and measures",
    properties: {
      estimate: safeSelect(
        "Basis",
        ["Forecast", "Actual"],
        "Whether this return uses projections or realized measurements.",
      ),
    },
  },
  context: {
    description:
      "Information about the environment in which a product, solution, or workflow operates. For a large solution this can include interfaces, users, external systems, and operational constraints.",
    properties: {
      environment: safeText(
        "Operating environment",
        "Physical, organizational, or technical setting the solution works in.",
      ),
      interfaces: safeText(
        "External interfaces",
        "Systems, people, or interfaces outside the solution that interact with it.",
      ),
    },
    documentation: [safeSource("Solution Context", "solution-context/")],
  },
  specification: {
    properties: {
      expectedBehavior: safeText(
        "Expected behavior",
        "Behavior the work should produce under stated conditions.",
      ),
      verification: safeText(
        "Verification approach",
        "Method used to check that the required behavior is achieved.",
      ),
    },
    documentation: [safeSource("SAFe Requirements Model", "safe-requirements-model/")],
  },
  metric: {
    properties: {
      kind: safeSelect(
        "Metric kind",
        [
          "Flow distribution",
          "Flow velocity",
          "Flow time",
          "Flow load",
          "Flow efficiency",
          "Flow predictability",
          "Product performance",
          "Customer or business value",
          "Competency",
          "AI performance",
          "Other",
        ],
        "What the metric helps assess. Record the unit and collection cadence separately.",
      ),
    },
    documentation: [
      safeSource("Measure and Grow", "measure-and-grow/"),
      safeSource("Key Performance Indicators", "value-stream-kpis/"),
    ],
  },
  safeRole: {
    description:
      "Named people, teams, or representative groups with defined responsibilities. Choose a role kind to model accountability, participation, or stewardship across either operating model.",
    properties: {
      kind: extendedProperty(
        legacyRole?.properties?.kind,
        [
          "Enterprise Executives",
          "ART Leadership",
          "Value Management Office",
          "System Team",
          "Product Designer",
          "Product Manager",
          "People Manager",
          "Lean-Agile Leader",
          "Executive Sponsor",
          "Change Agent",
          "Local Champion",
          "Marketing",
          "Procurement",
        ],
        "Select the role or group’s responsibilities in the modeled organization.",
        [roleSource, safeSource("ART Outcomes", "ain-safe-art-outcomes")],
      ),
    },
    documentation: [
      roleSource,
      safeSource("AI-Native ART roles", "ain-safe-ai-native-art/"),
      safeSource("Value Management Office", "value-management-office/"),
      safeSource("ART Outcomes", "ain-safe-art-outcomes"),
    ],
  },
  safeEvent: {
    description:
      "Scheduled collaboration or feedback event used for planning, coordination, governance, review, or improvement.",
    properties: {
      kind: extendedProperty(
        legacyEvent?.properties?.kind,
        [
          "Coach Sync",
          "PO Sync",
          "Team Backlog Refinement",
          "Pre-Plan",
          "Portfolio Sync",
          "Strategic Portfolio Review",
          "Strategic Investment Planning",
          "Problem-Solving Workshop",
          "Value Stream and ART Identification Workshop",
          "Team Formation Workshop",
        ],
        "Select the planning, review, alignment, or team event being modeled.",
        [cadenceSource, safeSource("Lean Governance", "lean-governance")],
      ),
    },
  },
  deliveryPipelineStage: {
    documentation: [
      safeSource("Continuous Exploration", "continuous-exploration/"),
      safeSource("Continuous Integration", "continuous-integration/"),
      safeSource("Continuous Deployment", "continuous-deployment/"),
      safeSource("Release on Demand", "release-on-demand/"),
    ],
  },
  solutionTrain: { documentation: [safeSource("Solution Train", "solution-train/")] },
  operationalValueStream: {
    documentation: [safeSource("Operational Value Streams", "operational-value-streams/")],
  },
  budgetGuardrail: { documentation: [safeSource("Guardrails", "guardrails/")] },
  milestone: { documentation: [safeSource("Roadmap", "roadmap/")] },
  nfr: { documentation: [safeSource("Nonfunctional Requirements", "nonfunctional-requirements/")] },
  architecturalRunway: {
    documentation: [safeSource("Architectural Runway", "architectural-runway/")],
  },
  objective: { documentation: [safeSource("Objectives and Key Results", "okrs/")] },
  keyResult: { documentation: [safeSource("Objectives and Key Results", "okrs/")] },
  piObjective: { documentation: [safeSource("PI Objectives", "pi-objectives/")] },
  aiEvaluation: {
    properties: {
      datasetReference: safeText(
        "Evaluation data",
        "Reference to the dataset or observations used in the evaluation.",
      ),
      evaluatedVersion: safeText(
        "Evaluated version",
        "Version of the model, output, or workflow that was evaluated.",
      ),
    },
  },
  aiModel: {
    description:
      "Versioned AI model used by an agent or workflow. Track the approved use, version, and evidence needed to govern it.",
    properties: {
      evaluatedOn: safeText(
        "Evaluation date",
        "Date the model was evaluated for the intended use.",
      ),
    },
  },
  embeddedPolicy: {
    properties: {
      threshold: safeText(
        "Control threshold",
        "Condition at which the embedded control acts or requires review.",
      ),
      escalation: safeText(
        "Escalation path",
        "Person or process that handles a control violation or exception.",
      ),
    },
  },
};

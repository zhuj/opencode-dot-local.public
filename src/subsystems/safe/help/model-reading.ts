import type { DocumentationLink } from "../../base/notation.ts";
import { safeBigPictureArticles, safeSource } from "../docs/catalog.ts";

export const roleSource = safeSource("SAFe Knowledge Base", "safe-knowledge-base");
export const cadenceSource = safeSource("Planning Interval", "planning-interval/");
const deliverySource = safeSource("Continuous Delivery Pipeline", "continuous-delivery-pipeline/");
const outcomesSource = safeSource(
  "Outcome-Driven Product Development",
  "ain-safe-outcome-driven-product-development-in-ai-native-safe",
);
const pipelineSource = safeSource("AI Innovation Pipeline", "ain-safe-ai-innovation-pipeline");
const governanceSource = safeSource(
  "AI Governance and Ethics",
  "ain-safe-ai-governance-and-ethics",
);
const systemsSource = safeSource(
  "Large Solution Integration and Delivery",
  "large-solution-integration-and-delivery-discipline/",
);

export function articleLinks(id: string): DocumentationLink[] {
  return safeBigPictureArticles.filter((article) => article.nodeTypes.includes(id));
}

export const edgeSources: Readonly<Record<string, DocumentationLink[]>> = {
  organizes: [safeSource("Development Value Streams", "development-value-streams/"), systemsSource],
  supports: [
    safeSource("Operational Value Streams", "operational-value-streams/"),
    systemsSource,
    safeSource("AI-Empowered Agility", "ai-empowered-agility"),
  ],
  delivers: [safeSource("Products and Solutions", "solution/"), systemsSource, outcomesSource],
  defines: [
    safeSource("Portfolio Strategy", "portfolio-strategy/"),
    safeSource("Product Vision and Roadmap", "ain-safe-product-vision-and-roadmap"),
    systemsSource,
  ],
  funds: [safeSource("Lean Budgets", "lean-budgets")],
  governs: [safeSource("Guardrails", "guardrails/"), governanceSource],
  managesBacklog: [safeSource("SAFe Requirements Model", "safe-requirements-model/")],
  tracks: [safeSource("SAFe Requirements Model", "safe-requirements-model/")],
  decomposesInto: [safeSource("SAFe Requirements Model", "safe-requirements-model/")],
  enables: [
    safeSource("Enablers", "enablers/"),
    safeSource("Architectural Runway", "architectural-runway/"),
  ],
  constrains: [
    safeSource("Nonfunctional Requirements", "nonfunctional-requirements/"),
    systemsSource,
  ],
  alignsTo: [
    safeSource("Strategic Themes", "strategic-themes"),
    safeSource("PI Objectives", "pi-objectives/"),
    systemsSource,
  ],
  schedules: [cadenceSource, safeSource("PI Outcome Planning", "ain-safe-pi-outcome-planning")],
  plans: [
    safeSource("PI Planning", "pi-planning/"),
    safeSource("PI Outcome Planning", "ain-safe-pi-outcome-planning"),
  ],
  contributesTo: [safeSource("PI Objectives", "pi-objectives/"), outcomesSource],
  dependsOn: [safeSource("PI Planning", "pi-planning/"), systemsSource],
  coordinatesWith: [systemsSource, safeSource("ART Sync", "art-sync")],
  threatens: [safeSource("PI Planning", "pi-planning/"), governanceSource],
  takesRoleOn: [roleSource],
  owns: [
    roleSource,
    safeSource("Lean Portfolio Management", "lean-portfolio-management-discipline/"),
    governanceSource,
    pipelineSource,
  ],
  approves: [safeSource("ART Outcomes", "ain-safe-art-outcomes")],
  usesPipeline: [deliverySource, pipelineSource],
  containsStage: [deliverySource, pipelineSource],
  nextStage: [deliverySource, pipelineSource],
  measuredBy: [safeSource("Objectives and Key Results", "okrs/"), outcomesSource],
  setsOutcome: [safeSource("ART Outcomes", "ain-safe-art-outcomes"), outcomesSource],
  refinesOutcome: [safeSource("ART Outcomes", "ain-safe-art-outcomes"), outcomesSource],
  prioritizes: [
    outcomesSource,
    safeSource(
      "Portfolio Outcomes and Investment Strategy",
      "ain-safe-portfolio-outcomes-and-investment-strategy",
    ),
  ],
  realizes: [outcomesSource, safeSource("Return on Investment", "ain-safe-return-on-investment")],
  informs: [safeSource("Feedback", "feedback"), outcomesSource],
  reviews: [
    safeSource("Sense and Respond", "ain-safe-sense-and-respond"),
    safeSource("System Demo", "system-demo/"),
  ],
  organizedAround: [
    safeSource("AI-Native ART", "ain-safe-ai-native-art/"),
    safeSource("Product Vision and Roadmap", "ain-safe-product-vision-and-roadmap"),
    safeSource(
      "Marketing with Agility",
      "team-and-technical-agility-discipline/marketing-with-agility-competency",
    ),
    safeSource("Go-to-Market", "ain-safe-go-to-market/"),
  ],
  frames: [
    safeSource("Intent, Specifications, and Context", "ain-safe-intent-specifications-context"),
  ],
  testsHypothesis: [safeSource("Product Innovation", "product-innovation/"), pipelineSource],
  produces: [
    pipelineSource,
    safeSource("Feedback", "feedback"),
    safeSource("Sense and Respond", "ain-safe-sense-and-respond"),
  ],
  runsWorkflow: [pipelineSource],
  uses: [
    pipelineSource,
    safeSource("Customer Centricity", "customer-centricity/"),
    safeSource("Intent, Specifications, and Context", "ain-safe-intent-specifications-context"),
  ],
  validates: [pipelineSource, governanceSource],
  mitigates: [governanceSource],
};

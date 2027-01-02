import type { DocumentationLink } from "../../base/notation.ts";

export type SafeFacet = "Core" | "AI-Native";
export type SafeDisciplineId =
  | "lean-portfolio-management"
  | "team-and-technical-agility"
  | "product-development-flow"
  | "large-solution-integration-and-delivery"
  | "leadership-and-culture";

export interface SafePublishedTopic {
  id: string;
  label: string;
  url: string;
  description: string;
  facets: readonly SafeFacet[];
  nodeTypes: readonly string[];
  status: "published";
}

export type SafeDiscipline = SafePublishedTopic & { id: SafeDisciplineId };
export type SafeCompetency = SafePublishedTopic & {
  disciplines: readonly SafeDisciplineId[];
  community?: true;
};
export interface SafeAnnouncedCompetency {
  id: string;
  label: string;
  url: string;
  disciplines: readonly SafeDisciplineId[];
  status: "announced";
}

export const safeFrameworkUrl = "https://framework.scaledagile.com/";
export const safeSource = (label: string, path: string): DocumentationLink => ({
  label,
  url: `${safeFrameworkUrl}${path}`,
});

const both = ["Core", "AI-Native"] as const;
const core = ["Core"] as const;
const ai = ["AI-Native"] as const;
const lpm = "lean-portfolio-management";
const tta = "team-and-technical-agility";
const pdf = "product-development-flow";
const lsid = "large-solution-integration-and-delivery";
const lc = "leadership-and-culture";

function topic(
  id: string,
  label: string,
  path: string,
  description: string,
  nodeTypes: string,
  facets: readonly SafeFacet[] = both,
): SafePublishedTopic {
  return {
    id,
    label,
    url: `${safeFrameworkUrl}${path}`,
    description,
    nodeTypes: nodeTypes.split(" "),
    facets,
    status: "published",
  };
}

function discipline(
  id: SafeDisciplineId,
  label: string,
  description: string,
  nodeTypes: string,
): SafeDiscipline {
  return { ...topic(id, label, `${id}-discipline/`, description, nodeTypes), id };
}

export const safeDisciplines = [
  discipline(
    lpm,
    "Lean Portfolio Management",
    "Connect strategy, portfolio operations, value-stream investment, and governance.",
    "enterprise portfolio portfolioStrategy portfolioVision strategicTheme roadmap developmentValueStream operationalValueStream leanBudget budgetGuardrail investmentHorizon investmentStrategy portfolioOutcome portfolioBacklog portfolioKanban epic enabler leanBusinessCase minimumViableProduct safeRole safeEvent leanGovernance enterpriseArchitecture referenceArchitecture objective keyResult metric realizedValue roi supplierAgreement",
  ),
  discipline(
    tta,
    "Team and Technical Agility",
    "Show how teams and trains collaborate, build in quality, and improve delivery flow.",
    "developmentValueStream art agileTeam teamCapability teamActivity safeRole pi iteration piObjective iterationGoal safeEvent piOutcomePlanning senseAndRespond teamBacklog artBacklog story feature enabler workAgreement nfr definitionOfDone builtInQuality testCase defect devOps continuousDeliveryPipeline deliveryPipelineStage deploymentEnvironment release architecturalRunway valueStreamMap metric improvementAction",
  ),
  discipline(
    pdf,
    "Product Development Flow",
    "Follow customer discovery, product direction, design, delivery, and feedback.",
    "customer persona customerJourney customerResearch customerFeedback product solution productStrategy productVision roadmap milestone productDesign productInnovation designAlternative minimumViableProduct hypothesis experiment aiPrototype art agileTeam epic capability feature story enabler nfr specification context evidence insight safeRole valueStreamMap continuousDeliveryPipeline deliveryPipelineStage release realizedValue objective keyResult metric marketingCampaign goToMarket adoptionPlan",
  ),
  discipline(
    lsid,
    "Large Solution Integration and Delivery",
    "Coordinate large solutions across value streams, trains, suppliers, and systems engineering.",
    "portfolio developmentValueStream operationalValueStream solution solutionComponent solutionTrain art agileTeam solutionTrainBacklog safeRole productVision roadmap milestone solutionIntent context systemModel systemInterface specification nfr designAlternative complianceRequirement evidence integrationPlan supplierAgreement supplierDeliverable capability feature enabler safeEvent pi iteration risk release",
  ),
  discipline(
    lc,
    "Leadership and Culture",
    "Model leadership actions, a guiding coalition, and the feedback that supports organizational change.",
    "enterprise portfolio safeRole operatingModel leanAgileMindset coreValue leanAgilePrinciple implementationRoadmap implementationStep guidingCoalition leanAgileCenterOfExcellence changeInitiative communityOfPractice learningPlan coachingPlan agileManagementTeam assessment improvementAction objective keyResult metric aiGovernance art agileTeam",
  ),
] as const;

function competency(
  parent: SafeDisciplineId,
  id: string,
  label: string,
  slug: string,
  description: string,
  nodes: string,
  options: { facets?: readonly SafeFacet[]; community?: true; alsoUnder?: SafeDisciplineId } = {},
): SafeCompetency {
  return {
    ...topic(id, label, `${parent}-discipline/${slug}/`, description, nodes, options.facets),
    disciplines: options.alsoUnder ? [parent, options.alsoUnder] : [parent],
    ...(options.community ? { community: true } : {}),
  };
}

export const safePublishedCompetencies: readonly SafeCompetency[] = [
  competency(
    lpm,
    "organizing-portfolios",
    "Organizing Portfolios",
    "organizing-portfolios-competency",
    "Structure portfolios around strategic direction, governance, and streams of value.",
    "enterprise portfolio portfolioStrategy portfolioVision strategicTheme developmentValueStream operationalValueStream leanBudget leanGovernance solution product safeRole",
  ),
  competency(
    lpm,
    "lean-agile-procurement",
    "Lean-Agile Procurement",
    "lean-agile-procurement-competency",
    "Connect a supplier relationship or agreement to delivered work, feedback, and procurement decisions.",
    "portfolio safeRole supplierAgreement supplierDeliverable solutionTrain developmentValueStream capability milestone evidence metric risk",
    { community: true },
  ),
  competency(
    lpm,
    "validating-investment-opportunities",
    "Validating Investment Opportunities",
    "validating-investment-opportunities-competency",
    "Trace an epic from its business case and hypotheses through an MVP to an investment decision.",
    "portfolio portfolioBacklog portfolioKanban epic leanBusinessCase hypothesis minimumViableProduct experiment customerFeedback evidence investmentStrategy metric roi keyResult safeRole",
  ),
  competency(
    lpm,
    "enabling-agility-with-enterprise-architecture",
    "Enabling Agility with Enterprise Architecture",
    "enabling-agility-with-enterprise-architecture-competency",
    "Record shared architecture direction and investments that make delivery teams more adaptable.",
    "portfolio portfolioStrategy enterpriseArchitecture referenceArchitecture safeRole developmentValueStream architecturalRunway art enabler solution systemModel nfr",
  ),
  competency(
    lpm,
    "managing-a-balanced-portfolio",
    "Managing a Balanced Portfolio",
    "managing-a-balanced-portfolio-competency",
    "Review capacity allocation and make trade-offs across investment horizons and portfolio work.",
    "portfolio portfolioStrategy strategicTheme roadmap investmentHorizon leanBudget budgetGuardrail portfolioBacklog portfolioKanban epic enabler product solution safeEvent metric roi",
  ),
  competency(
    lpm,
    "transitioning-to-value-stream-funding",
    "Transitioning to Value Stream Funding",
    "transitioning-to-value-stream-funding-competency",
    "Show how portfolio funding and guardrails support the streams that deliver value.",
    "portfolio portfolioStrategy developmentValueStream operationalValueStream leanBudget budgetGuardrail investmentHorizon investmentStrategy safeEvent safeRole epic metric",
  ),
  competency(
    tta,
    "creating-great-agile-teams",
    "Creating Great Agile Teams",
    "creating-great-agile-teams-competency",
    "Represent team purpose, working agreements, roles, backlog, and improvement practices.",
    "art agileTeam safeRole workAgreement teamBacklog story iteration iterationGoal safeEvent definitionOfDone assessment improvementAction metric",
  ),
  competency(
    tta,
    "developing-quality-software",
    "Developing Quality Software",
    "developing-quality-software-competency",
    "Link engineering work to built-in quality practices and evidence of verification.",
    "agileTeam teamBacklog feature story enabler nfr builtInQuality definitionOfDone testCase defect devOps deliveryPipelineStage deploymentEnvironment release evidence",
  ),
  competency(
    tta,
    "launching-agile-business-teams-and-trains",
    "Launching Agile Business Teams and Trains",
    "launching-agile-business-teams-and-trains-competency",
    "Organize business teams and trains around operational value and a launch plan.",
    "operationalValueStream developmentValueStream art agileTeam safeRole workAgreement implementationRoadmap implementationStep changeInitiative teamBacklog safeEvent assessment customer metric",
  ),
  competency(
    tta,
    "continuously-delivering-value",
    "Continuously Delivering Value",
    "continuously-delivering-value-competency",
    "Visualize value-stream delivery, feedback, and the changes that improve flow.",
    "developmentValueStream valueStreamMap art agileTeam continuousDeliveryPipeline deliveryPipelineStage devOps deploymentEnvironment release metric customerFeedback improvementAction",
  ),
  competency(
    tta,
    "marketing-with-agility",
    "Marketing with Agility",
    "marketing-with-agility-competency",
    "Connect marketing campaigns to customer needs, work, launch plans, and observed performance.",
    "customer persona customerFeedback product productVision roadmap art agileTeam teamBacklog feature story marketingCampaign goToMarket adoptionPlan release metric evidence",
    { community: true, alsoUnder: pdf },
  ),
  competency(
    tta,
    "implementing-the-architectural-runway",
    "Implementing the Architectural Runway",
    "implementing-the-architectural-runway-competency",
    "Connect current architecture and enabling work to future features and capabilities.",
    "enterpriseArchitecture referenceArchitecture architecturalRunway safeRole solution systemInterface nfr art artBacklog capability feature enabler roadmap milestone",
  ),
  competency(
    pdf,
    "organizing-teams-and-arts-around-value",
    "Organizing Teams and ARTs Around Value",
    "organizing-teams-and-arts-competency",
    "Align team and train responsibilities with products and end-to-end value streams.",
    "customer product solution productVision developmentValueStream operationalValueStream art agileTeam safeRole teamCapability workAgreement valueStreamMap metric",
  ),
  competency(
    pdf,
    "measuring-product-performance",
    "Measuring Product Performance",
    "measuring-product-performance-competency",
    "Trace product measures to goals, releases, customer evidence, and realized value.",
    "customer product productVision productStrategy roadmap objective keyResult metric release customerFeedback evidence insight realizedValue roi",
  ),
  competency(
    pdf,
    "accelerating-product-flow",
    "Accelerating Product Flow",
    "accelerating-product-flow",
    "Identify product flow impediments and connect improvements to delivery and feedback.",
    "developmentValueStream valueStreamMap product art agileTeam artBacklog feature continuousDeliveryPipeline deliveryPipelineStage devOps release metric improvementAction customerFeedback",
  ),
  competency(
    pdf,
    "harnessing-customer-feedback",
    "Harnessing Customer Feedback",
    "harnessing-customer-feedback-competency",
    "Connect customer feedback to the research, learning, and product decisions it informs.",
    "customer persona customerJourney customerResearch customerDemo customerFeedback product productDesign productVision roadmap hypothesis experiment aiPrototype evidence insight feature metric",
  ),
  competency(
    pdf,
    "creating-responsive-roadmaps",
    "Creating Responsive Roadmaps",
    "creating-responsive-roadmaps-competency",
    "Tie the roadmap to direction, priorities, milestones, and learning that can change the forecast.",
    "product solution productStrategy productVision roadmap milestone objective keyResult artOutcome feature experiment customerFeedback evidence insight metric",
  ),
  competency(
    pdf,
    "integrating-product-design",
    "Integrating Product Design",
    "integrating-product-design-competency",
    "Connect design and discovery to what teams build and what customers learn from it.",
    "customer persona customerJourney customerResearch product productDesign hypothesis experiment aiPrototype designAlternative safeRole art agileTeam feature story customerFeedback evidence",
  ),
  competency(
    pdf,
    "scaling-agile-requirements",
    "Scaling Agile Requirements",
    "scaling-agile-requirements-competency",
    "Follow progressively finer work and its intent, constraints, and acceptance criteria.",
    "strategicTheme productVision roadmap portfolioBacklog artBacklog teamBacklog epic capability feature story enabler nfr intent specification context testCase",
  ),
  competency(
    lsid,
    "coordinating-large-solution-delivery",
    "Coordinating Large Solution Delivery",
    "coordinating-large-solution-delivery-competency",
    "Connect multiple trains and suppliers through cadence, integration, dependencies, and shared feedback.",
    "developmentValueStream solution solutionTrain art safeRole solutionTrainBacklog capability feature pi safeEvent integrationPlan supplierAgreement supplierDeliverable roadmap milestone risk",
  ),
  competency(
    lsid,
    "organizing-around-value-for-large-solutions",
    "Organizing Around Value for Large Solutions",
    "organizing-around-value-for-large-solutions-competency",
    "Show nested or networked streams and the trains and suppliers building a large solution.",
    "portfolio operationalValueStream developmentValueStream solution solutionComponent solutionTrain art agileTeam safeRole supplierAgreement supplierDeliverable solutionIntent roadmap",
  ),
  competency(
    lsid,
    "lean-systems-engineering",
    "Lean Systems Engineering",
    "lean-systems-engineering-competency",
    "Connect architecture, models, context, requirements, design alternatives, and verification.",
    "solution solutionComponent solutionIntent systemModel systemInterface context specification nfr complianceRequirement designAlternative integrationPlan testCase evidence enabler safeRole",
  ),
  competency(
    lsid,
    "large-solution-roadmapping",
    "Large Solution Roadmapping",
    "large-solution-roadmapping-competency",
    "Align roadmaps, milestones, constraints, and dependencies across contributing teams and suppliers.",
    "developmentValueStream solution solutionTrain art productVision solutionIntent roadmap milestone capability enabler supplierAgreement supplierDeliverable integrationPlan risk safeEvent pi",
  ),
  competency(
    lc,
    "building-an-ai-organization",
    "Building an AI Organization",
    "building-an-ai-organization-competency",
    "Coordinate leadership, adoption, trusted AI practices, and evidence of value across the enterprise.",
    "enterprise portfolio portfolioOutcome operatingModel changeInitiative guidingCoalition implementationRoadmap implementationStep aiGovernance aiValueArchitect sharedPlatform curatedData aiWorkflow embeddedPolicy assessment metric roi",
    { facets: ai },
  ),
  competency(
    lc,
    "leading-change",
    "Leading Change",
    "leading-change-competency",
    "Connect change initiatives to their guiding coalition, roadmap, and improvement feedback.",
    "enterprise guidingCoalition leanAgileCenterOfExcellence safeRole leanAgileMindset coreValue leanAgilePrinciple changeInitiative implementationRoadmap implementationStep coachingPlan communityOfPractice assessment improvementAction metric",
  ),
  competency(
    lc,
    "transforming-people-development",
    "Transforming People Development",
    "transforming-people-development-competency",
    "Align learning, coaching, and workforce development with changing organizational needs.",
    "enterprise agileTeam safeRole learningPlan coachingPlan communityOfPractice leanAgileMindset changeInitiative assessment improvementAction metric",
    { community: true },
  ),
  competency(
    lc,
    "operating-agile-management-teams",
    "Operating Agile Management Teams",
    "operating-agile-management-teams-competency",
    "Model the management team, its work, and the feedback that guides change.",
    "enterprise portfolio agileManagementTeam safeRole operatingModel guidingCoalition changeInitiative workAgreement objective keyResult metric assessment improvementAction",
    { community: true },
  ),
];

function announced(parent: SafeDisciplineId, id: string, label: string): SafeAnnouncedCompetency {
  return {
    id,
    label,
    status: "announced",
    url: `${safeFrameworkUrl}${parent}-discipline/`,
    disciplines: [parent],
  };
}

export const safeAnnouncedCompetencies: readonly SafeAnnouncedCompetency[] = [
  announced(lpm, "formulating-portfolio-strategy", "Formulating Portfolio Strategy"),
  announced(lpm, "measuring-portfolio-performance", "Measuring Portfolio Performance"),
  announced(lpm, "operating-a-portfolio", "Operating a Portfolio"),
  announced(
    tta,
    "integrating-software-and-hardware-teams",
    "Integrating Software and Hardware Teams",
  ),
  announced(tta, "cross-team-coordination", "Cross-Team Coordination"),
  announced(tta, "agile-requirements-management", "Agile Requirements Management"),
  announced(pdf, "creating-an-innovation-culture", "Creating an Innovation Culture"),
  announced(lsid, "large-solution-vision", "Large Solution Vision"),
  announced(lsid, "supplier-collaboration", "Supplier Collaboration"),
  announced(lc, "developing-leaders", "Developing Leaders"),
  announced(lc, "adapting-and-innovating", "Adapting and Innovating"),
  announced(lc, "leading-by-example", "Leading by Example"),
  announced(lc, "balancing-the-dual-os", "Balancing the Dual OS"),
];

export const safeCoreBigPicture = topic(
  "core-big-picture",
  "Core SAFe Big Picture",
  "",
  "Explore the Core operating model across strategy, portfolios, value streams, teams, and the delivery cadence.",
  "enterprise portfolio portfolioStrategy portfolioVision strategicTheme leanBudget budgetGuardrail developmentValueStream operationalValueStream customer product solution productVision productInnovation roadmap milestone solutionTrain art agileTeam portfolioBacklog solutionTrainBacklog artBacklog teamBacklog epic capability feature story enabler nfr pi iteration piObjective iterationGoal risk safeEvent artPlanningBoard safeRole continuousDeliveryPipeline deliveryPipelineStage architecturalRunway objective keyResult metric realizedValue customerFeedback valueStreamMap leanAgileMindset coreValue leanAgilePrinciple operatingModel implementationRoadmap implementationStep assessment improvementAction integratedDelivery aiEmpoweredAgility leanBusinessCase minimumViableProduct evidence insight portfolioKanban release",
  core,
);

export const safeAiBigPicture = topic(
  "ai-native-big-picture",
  "AI-Native SAFe Big Picture",
  "",
  "Explore the AI-Native operating model, from portfolio investments and outcome priorities to measured customer value.",
  "enterprise portfolio portfolioStrategy portfolioVision strategicTheme developmentValueStream operationalValueStream customer product solution productVision roadmap milestone art agileTeam safeRole teamCapability teamActivity aiValueArchitect pi iteration piOutcomePlanning piOutcomePlanningBoard senseAndRespond customerDemo portfolioOutcome artOutcome piOutcome teamOutcome investmentStrategy keyResult metric feature enabler experiment aiPrototype hypothesis aiInnovationPipeline aiPipelineStage aiWorkflow embeddedPolicy evidence insight sharedPlatform aiGovernance curatedData intent specification context realizedValue roi goToMarket adoptionPlan release implementationRoadmap implementationStep leanAgileMindset coreValue leanAgilePrinciple aiRisk aiDecision humanReview aiEvaluation aiAgent aiModel marketingCampaign changeInitiative investmentHorizon",
  ai,
);

export const safeDetailTopics = [
  topic(
    "ai-outcomes",
    "AI-Native outcomes and evidence",
    "ain-safe-outcome-driven-product-development-in-ai-native-safe",
    "Connect outcome refinement, investment, output choices, measures, and feedback in the outcome loop.",
    "portfolio art agileTeam pi investmentStrategy investmentHorizon productVision roadmap portfolioOutcome artOutcome piOutcome teamOutcome objective keyResult metric realizedValue roi product solution feature enabler story epic capability nfr experiment aiPrototype hypothesis evidence insight customerFeedback piOutcomePlanning piOutcomePlanningBoard senseAndRespond customerDemo aiValueArchitect teamCapability",
    ai,
  ),
  topic(
    "ai-innovation-pipeline",
    "AI Innovation Pipeline",
    "ain-safe-ai-innovation-pipeline",
    "Trace pipeline stages, enabling components, outputs, and the feedback used to improve them.",
    "portfolio art agileTeam aiInnovationPipeline aiPipelineStage aiWorkflow embeddedPolicy sharedPlatform evidence insight aiAgent aiModel curatedData aiEvaluation humanReview specification aiPrototype experiment feature enabler hypothesis release metric",
    ai,
  ),
  topic(
    "ai-governance",
    "AI workflows and governance",
    "ain-safe-ai-governance-and-ethics",
    "Trace accountable roles, policies, data access, evaluation, and decisions to the workflows they govern.",
    "portfolio art agileTeam safeRole aiValueArchitect teamCapability piOutcomePlanning piOutcomePlanningBoard senseAndRespond customerDemo intent specification context curatedData aiInnovationPipeline aiPipelineStage aiWorkflow sharedPlatform aiAgent aiModel aiGovernance embeddedPolicy aiRisk humanReview aiEvaluation evidence insight aiDecision metric roi",
    ai,
  ),
  topic(
    "ai-native-arts-and-teams",
    "AI-Native ARTs and teams",
    "ain-safe-ai-native-art/",
    "Connect product-oriented ARTs, teams in continuous flow, AI Value Architects, and cadence-based events.",
    "product solution productVision roadmap developmentValueStream art agileTeam teamCapability teamActivity safeRole aiValueArchitect artOutcome piOutcome teamOutcome pi iteration piOutcomePlanning piOutcomePlanningBoard senseAndRespond customerDemo aiInnovationPipeline",
    ai,
  ),
  topic(
    "ai-grounding",
    "Intent, specifications, context, and data",
    "ain-safe-intent-specifications-context",
    "Trace grounding information to the workflows, agents, outputs, and evaluations that use it.",
    "intent specification context curatedData aiWorkflow aiAgent aiModel aiEvaluation humanReview embeddedPolicy aiDecision evidence product solution feature enabler aiPrototype experiment hypothesis portfolioOutcome artOutcome piOutcome teamOutcome",
    ai,
  ),
  topic(
    "ai-implementation",
    "AI-Native implementation",
    "ai-native-safe-implementation-roadmap/",
    "Model adoption phases, organizational change, return on investment, and evidence of progress.",
    "enterprise portfolio operatingModel changeInitiative guidingCoalition implementationRoadmap implementationStep art agileTeam aiValueArchitect assessment improvementAction portfolioOutcome artOutcome investmentStrategy keyResult metric realizedValue roi",
    ai,
  ),
  topic(
    "go-to-market",
    "Go-to-Market and adoption",
    "ain-safe-go-to-market/",
    "Trace a launch from product direction and release through adoption and measured value.",
    "goToMarket adoptionPlan marketingCampaign product productVision roadmap release customer persona customerFeedback productStrategy realizedValue roi keyResult metric evidence",
    ai,
  ),
  topic(
    "ai-investment-and-roi",
    "Portfolio outcomes, investment, and ROI",
    "ain-safe-portfolio-outcomes-and-investment-strategy",
    "Connect outcome priorities, spending choices, and forecast and realized returns.",
    "enterprise portfolio portfolioStrategy leanBudget budgetGuardrail investmentStrategy investmentHorizon portfolioOutcome artOutcome product solution keyResult metric realizedValue roi evidence aiGovernance",
    ai,
  ),
  topic(
    "ai-planning-and-sense-respond",
    "PI Outcome Planning and Sense and Respond",
    "ain-safe-pi-outcome-planning",
    "Trace outcomes through planning, continuous team activities, ART review, and customer feedback.",
    "art agileTeam safeRole aiValueArchitect teamCapability teamActivity pi iteration piOutcomePlanning piOutcomePlanningBoard senseAndRespond customerDemo artOutcome piOutcome teamOutcome risk aiRisk milestone experiment feature keyResult metric evidence insight",
    ai,
  ),
  topic(
    "core-implementation",
    "Core SAFe implementation",
    "implementation-roadmap/",
    "Show leadership alignment, launch preparation, operation, and continuous improvement.",
    "enterprise portfolio operatingModel guidingCoalition safeRole leanAgileCenterOfExcellence implementationRoadmap implementationStep changeInitiative communityOfPractice coachingPlan developmentValueStream art agileTeam assessment improvementAction metric",
    core,
  ),
  topic(
    "essential-configuration",
    "Essential SAFe",
    "essential-safe/",
    "Focus on the Agile Release Train and the teams, work, cadence, and delivery practices it coordinates.",
    "customer product solution productVision roadmap art agileTeam safeRole artBacklog teamBacklog feature story enabler nfr pi iteration iterationGoal safeEvent artPlanningBoard piObjective risk continuousDeliveryPipeline deliveryPipelineStage architecturalRunway metric",
    core,
  ),
  topic(
    "large-solution-configuration",
    "Large Solution SAFe",
    "large-solution-safe/",
    "Focus on solution trains, shared solution direction, suppliers, and integration.",
    "customer solution solutionTrain art agileTeam safeRole solutionTrainBacklog artBacklog capability feature enabler productVision roadmap milestone pi iteration safeEvent solutionIntent context specification systemModel systemInterface nfr complianceRequirement integrationPlan supplierAgreement supplierDeliverable risk release",
    core,
  ),
  topic(
    "portfolio-configuration",
    "Portfolio SAFe",
    "posters/",
    "Focus on portfolio direction, resource allocation, and the value streams that implement strategy.",
    "enterprise portfolio portfolioStrategy portfolioVision strategicTheme roadmap leanBudget budgetGuardrail leanGovernance developmentValueStream operationalValueStream portfolioBacklog portfolioKanban epic leanBusinessCase minimumViableProduct safeRole safeEvent art customer product solution metric objective keyResult",
    core,
  ),
  topic(
    "full-configuration",
    "Full SAFe",
    "posters/",
    "Use the Core operating model across portfolio, large solution, ART, and team scopes.",
    "enterprise portfolio portfolioStrategy portfolioVision strategicTheme portfolioBacklog leanBudget budgetGuardrail developmentValueStream operationalValueStream customer product solution productVision roadmap milestone solutionTrain art agileTeam solutionTrainBacklog artBacklog teamBacklog epic capability feature story enabler nfr safeRole pi iteration safeEvent piObjective artPlanningBoard risk solutionIntent context systemModel integrationPlan supplierAgreement continuousDeliveryPipeline deliveryPipelineStage architecturalRunway metric",
    core,
  ),
] as const;

export interface SafeArticleCoverage extends DocumentationLink {
  facet: SafeFacet;
  nodeTypes: readonly string[];
}

function articles(
  facet: SafeFacet,
  rows: readonly [label: string, path: string, nodeTypes: string][],
): SafeArticleCoverage[] {
  return rows.map(([label, path, nodeTypes]) => ({
    ...safeSource(label, path),
    facet,
    nodeTypes: nodeTypes.split(" "),
  }));
}

/** Individually indexed Big Picture articles and the nodes that represent their subject matter. */
export const safeBigPictureArticles: readonly SafeArticleCoverage[] = [
  ...articles("Core", [
    ["Agile Release Train", "agile-release-train/", "art"],
    ["Agile Teams", "agile-teams/", "agileTeam"],
    ["AI-Empowered Agility", "ai-empowered-agility", "aiEmpoweredAgility"],
    [
      "ART and Solution Train Backlog",
      "art-and-solution-train-backlogs/",
      "artBacklog solutionTrainBacklog",
    ],
    ["Inspect and Adapt", "inspect-and-adapt/", "safeEvent improvementAction"],
    ["PI Planning", "pi-planning/", "safeEvent artPlanningBoard risk"],
    ["System Demo", "system-demo/", "safeEvent"],
    ["Business Owners", "business-owners/", "safeRole"],
    ["Business Value", "business-value/", "realizedValue"],
    [
      "Continuous Delivery Pipeline",
      "continuous-delivery-pipeline/",
      "continuousDeliveryPipeline deliveryPipelineStage",
    ],
    ["Coordinate and Deliver", "coordinate-and-deliver/", "integratedDelivery"],
    ["Core Values", "safe-core-values", "coreValue"],
    ["Customer Centricity", "customer-centricity/", "customer"],
    ["Customizing SAFe", "customizing-safe", "operatingModel"],
    ["Development Value Streams", "development-value-streams", "developmentValueStream"],
    ["Enablers", "enablers/", "enabler"],
    ["Enterprise", "enterprise/", "enterprise"],
    ["Epic", "epic/", "epic leanBusinessCase minimumViableProduct"],
    ["Features and Capabilities", "features-and-capabilities/", "feature capability"],
    ["Feedback", "feedback", "customerFeedback evidence insight"],
    ["Flow", "accelerating-flow-with-safe/", "valueStreamMap metric improvementAction"],
    ["Government", "Government/", "enterprise operatingModel"],
    [
      "Implementation Roadmap",
      "implementation-roadmap/",
      "implementationRoadmap implementationStep",
    ],
    ["IP Iteration", "innovation-and-planning-iteration/", "iteration"],
    ["Iterations", "iterations/", "iteration"],
    ["Lean-Agile Mindset", "lean-agile-mindset", "leanAgileMindset"],
    ["Lean Budgets", "lean-budgets", "leanBudget budgetGuardrail"],
    ["Measure and Grow", "measure-and-grow/", "assessment improvementAction"],
    [
      "Mindset, Values, and Principles",
      "lean-agile-mindset-safe-core-values-safe-principles/",
      "leanAgileMindset coreValue leanAgilePrinciple",
    ],
    ["Planning Interval", "planning-interval/", "pi"],
    ["Portfolio", "portfolio/", "portfolio"],
    ["Portfolio Backlog", "portfolio-backlog/", "portfolioBacklog portfolioKanban"],
    ["Portfolio Leadership", "portfolio-leadership/", "safeRole"],
    ["Portfolio Strategy", "portfolio-strategy/", "portfolioStrategy"],
    ["Portfolio Vision", "portfolio-vision/", "portfolioVision"],
    ["Product Innovation", "product-innovation/", "productInnovation"],
    ["Product Management", "product-management/", "safeRole"],
    ["Product Owner", "product-owner/", "safeRole"],
    ["Release on Demand", "release-on-demand/", "deliveryPipelineStage release"],
    ["Release Train Engineer", "release-train-engineer/", "safeRole"],
    ["Roadmap", "roadmap/", "roadmap"],
    ["SAFe Lean-Agile Principles", "safe-lean-agile-principles", "leanAgilePrinciple"],
    ["SAFe Practice Consultant", "spc/", "safeRole"],
    ["Scrum Master / Team Coach", "scrum-master-team-coach/", "safeRole"],
    ["Products and Solutions", "solution/", "product solution"],
    ["Story", "story/", "story"],
    ["Strategic Themes", "strategic-themes", "strategicTheme"],
    ["System Architect", "system-architect/", "safeRole"],
    ["Team Backlogs", "team-backlog/", "teamBacklog"],
    [
      "Value Streams",
      "development-value-streams/",
      "developmentValueStream operationalValueStream",
    ],
  ]),
  ...articles("AI-Native", [
    [
      "AI Governance and Ethics",
      "ain-safe-ai-governance-and-ethics",
      "aiGovernance embeddedPolicy aiRisk aiDecision humanReview",
    ],
    [
      "AI Innovation Pipeline",
      "ain-safe-ai-innovation-pipeline",
      "aiInnovationPipeline aiPipelineStage aiWorkflow sharedPlatform embeddedPolicy evidence insight aiEvaluation aiAgent aiModel",
    ],
    ["AI-Native ART", "ain-safe-ai-native-art/", "art"],
    ["AI-Native Teams", "ain-safe-ai-native-teams", "agileTeam teamCapability teamActivity"],
    ["AI Value Architect", "ain-safe-ai-value-architect", "aiValueArchitect"],
    ["ART Outcomes", "ain-safe-art-outcomes", "artOutcome piOutcome teamOutcome"],
    ["Business Owners", "ain-safe-ai-native-art", "safeRole"],
    ["Curated Data", "ain-safe-curated-data", "curatedData"],
    ["Customer", "customer-centricity/", "customer"],
    ["Customer and Business Value", "business-value", "realizedValue"],
    ["Go-to-Market", "ain-safe-go-to-market/", "goToMarket adoptionPlan marketingCampaign release"],
    [
      "Intent, Specifications, and Context",
      "ain-safe-intent-specifications-context",
      "intent specification context",
    ],
    [
      "Implementation Roadmap",
      "ai-native-safe-implementation-roadmap/",
      "implementationRoadmap implementationStep changeInitiative",
    ],
    [
      "Mindset, Values, and Principles",
      "lean-agile-mindset-safe-core-values-safe-principles/",
      "leanAgileMindset coreValue leanAgilePrinciple",
    ],
    [
      "Outcome-Driven Development",
      "ain-safe-outcome-driven-product-development-in-ai-native-safe",
      "portfolioOutcome artOutcome piOutcome teamOutcome product solution feature enabler aiPrototype experiment hypothesis realizedValue keyResult metric",
    ],
    [
      "PI Outcome Planning",
      "ain-safe-pi-outcome-planning",
      "piOutcomePlanning piOutcomePlanningBoard piOutcome teamOutcome",
    ],
    ["Portfolio Leadership", "portfolio-leadership", "safeRole"],
    [
      "Portfolio Outcomes and Investment Strategy",
      "ain-safe-portfolio-outcomes-and-investment-strategy",
      "portfolioOutcome investmentStrategy investmentHorizon",
    ],
    ["Products and Solutions", "solution/", "product solution"],
    ["Product Vision and Roadmap", "ain-safe-product-vision-and-roadmap", "productVision roadmap"],
    ["Return on Investment", "ain-safe-return-on-investment", "roi"],
    ["Sense and Respond", "ain-safe-sense-and-respond", "senseAndRespond customerDemo"],
    ["Value Streams", "development-value-streams", "developmentValueStream operationalValueStream"],
  ]),
];

export const safeCoverageManifest = {
  disciplines: safeDisciplines,
  competencies: [...safePublishedCompetencies, ...safeAnnouncedCompetencies],
  bigPictures: [safeCoreBigPicture, safeAiBigPicture],
  details: safeDetailTopics,
  bigPictureArticles: safeBigPictureArticles,
};

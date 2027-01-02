import { safeSource } from "../docs/catalog.ts";
import { aiImplementation } from "./detail-nodes.ts";
import type { SafeEdge } from "./types.ts";

export type SafeConnection = NonNullable<SafeEdge["connections"]>[number];

export function safePairs(sources: string, targets: string): SafeConnection[] {
  return sources
    .split(" ")
    .flatMap((source) => targets.split(" ").map((target) => ({ source, target })));
}

const p = safePairs;

export const safeDetailConnections: Readonly<Record<string, SafeConnection[]>> = {
  organizes: [
    ...p("developmentValueStream", "developmentValueStream"),
    ...p("guidingCoalition", "leanAgileCenterOfExcellence"),
    ...p("enterprise", "guidingCoalition agileManagementTeam communityOfPractice"),
    ...p("agileManagementTeam", "guidingCoalition"),
  ],
  supports: [
    ...p("leanAgileCenterOfExcellence", "guidingCoalition changeInitiative art agileTeam"),
    ...p("communityOfPractice", "learningPlan coachingPlan agileTeam"),
    ...p("supplierAgreement", "supplierDeliverable solutionTrain"),
    ...p("builtInQuality devOps", "continuousDeliveryPipeline agileTeam"),
    ...p("systemInterface", "integrationPlan"),
    ...p("marketingCampaign adoptionPlan", "goToMarket"),
    ...p("aiEmpoweredAgility", "changeInitiative aiWorkflow art agileTeam"),
  ],
  delivers: [
    ...p("developmentValueStream", "product"),
    ...p("solutionTrain art", "solutionComponent release"),
    ...p("agileTeam", "minimumViableProduct"),
    ...p("safeRole", "supplierDeliverable"),
    ...p("supplierDeliverable", "solutionComponent"),
  ],
  defines: [
    ...p("enterprise", "operatingModel enterpriseArchitecture"),
    ...p("portfolio", "leanGovernance investmentHorizon"),
    ...p("portfolioStrategy portfolioVision", "roadmap"),
    ...p("product solution", "productStrategy"),
    ...p("productStrategy productVision", "roadmap"),
    ...p("productStrategy", "productVision goToMarket"),
    ...p("epic", "leanBusinessCase"),
    ...p("developmentValueStream", "valueStreamMap productVision roadmap solutionIntent"),
    ...p("enterpriseArchitecture", "referenceArchitecture"),
    ...p("solutionComponent", "systemInterface"),
    ...p("solution", "solutionIntent context integrationPlan"),
    ...p("solutionIntent", "specification nfr"),
    ...p("systemModel", "systemInterface"),
    ...p("agileTeam", "workAgreement definitionOfDone"),
    ...p("agileManagementTeam", "workAgreement"),
    ...p("changeInitiative operatingModel", "implementationRoadmap"),
  ],
  funds: [
    ...p("leanBudget investmentStrategy", "investmentHorizon"),
    ...p("investmentHorizon", "epic product solution"),
  ],
  governs: [
    ...p(
      "leanGovernance",
      "budgetGuardrail portfolioKanban investmentHorizon supplierAgreement aiGovernance",
    ),
    ...p("budgetGuardrail", "investmentHorizon"),
    ...p("embeddedPolicy", "aiDecision"),
    ...p("aiGovernance", "aiDecision"),
    ...p("complianceRequirement", "supplierAgreement integrationPlan release"),
  ],
  managesBacklog: p("portfolioKanban", "portfolioBacklog"),
  tracks: [
    ...p("portfolioKanban", "epic leanBusinessCase minimumViableProduct"),
    ...p("teamBacklog", "defect improvementAction"),
  ],
  enables: [
    ...p("enterpriseArchitecture referenceArchitecture", "architecturalRunway"),
    ...p("supplierDeliverable", "capability"),
    ...p(
      "enabler",
      "systemModel systemInterface integrationPlan builtInQuality devOps deploymentEnvironment",
    ),
    ...p("designAlternative", "productDesign solutionComponent"),
    ...p("coachingPlan learningPlan", "changeInitiative implementationStep"),
    ...p("deploymentEnvironment", "release"),
  ],
  constrains: [
    ...p("nfr", "solutionComponent systemInterface systemModel productDesign"),
    ...p(
      "complianceRequirement",
      "solution solutionComponent solutionIntent specification systemModel",
    ),
    ...p("definitionOfDone", "feature story enabler release"),
  ],
  alignsTo: [
    ...p("productStrategy productVision roadmap", "strategicTheme productVision objective"),
    ...p("solutionIntent", "productVision roadmap"),
    ...p("iterationGoal", "piObjective"),
    ...p("operatingModel changeInitiative", "leanAgileMindset coreValue leanAgilePrinciple"),
    ...p("implementationStep", "objective portfolioOutcome artOutcome"),
    ...p("goToMarket", "productVision roadmap artOutcome"),
  ]
    .filter((pair) => pair.source !== pair.target)
    // Distinct value-stream roadmaps can align with a broader solution roadmap.
    .concat(p("roadmap", "roadmap")),
  schedules: [
    ...p("solutionTrain", "safeEvent"),
    ...p("roadmap", "release"),
    ...p("integrationPlan", "safeEvent milestone"),
    ...p("goToMarket", "release milestone"),
  ],
  plans: [
    ...p("iteration agileTeam", "iterationGoal"),
    ...p("safeEvent", "improvementAction integrationPlan"),
    ...p("integrationPlan", "capability feature supplierDeliverable"),
    ...p("goToMarket", "marketingCampaign adoptionPlan"),
    ...p("guidingCoalition agileManagementTeam", "changeInitiative"),
    ...p("implementationStep", "coachingPlan learningPlan assessment"),
  ],
  contributesTo: [
    ...p("story feature enabler", "iterationGoal"),
    ...p("supplierDeliverable solutionComponent", "solution"),
    ...p("minimumViableProduct", "realizedValue"),
    ...p("marketingCampaign adoptionPlan", "realizedValue"),
    ...p("improvementAction", "objective changeInitiative"),
  ],
  dependsOn: [
    ...p("milestone capability feature", "supplierDeliverable release"),
    ...p("supplierDeliverable release", "milestone capability feature"),
    ...p("release", "release"),
    ...p("supplierDeliverable", "supplierDeliverable"),
    ...p("implementationStep", "implementationStep"),
  ],
  coordinatesWith: [
    ...p("developmentValueStream", "developmentValueStream"),
    ...p("solutionTrain", "solutionTrain"),
    ...p("safeRole", "safeRole aiValueArchitect"),
    ...p("aiValueArchitect", "safeRole"),
    ...p("guidingCoalition", "agileManagementTeam"),
  ],
  threatens: [
    ...p(
      "risk",
      "supplierAgreement supplierDeliverable solutionComponent integrationPlan release changeInitiative",
    ),
    ...p("aiRisk", "goToMarket adoptionPlan"),
  ],
  takesRoleOn: p(
    "safeRole",
    "guidingCoalition leanAgileCenterOfExcellence communityOfPractice agileManagementTeam",
  ),
  owns: [
    ...p(
      "safeRole",
      "leanBusinessCase productStrategy productVision roadmap productDesign supplierAgreement enterpriseArchitecture solutionIntent systemModel integrationPlan goToMarket marketingCampaign implementationRoadmap changeInitiative aiDecision portfolioStrategy portfolioVision investmentStrategy leanGovernance aiGovernance",
    ),
    ...p("art", "aiInnovationPipeline"),
  ],
  usesPipeline: p("developmentValueStream", "continuousDeliveryPipeline aiInnovationPipeline"),
  measuredBy: p(
    "product solution portfolio developmentValueStream operationalValueStream art agileTeam iterationGoal release valueStreamMap marketingCampaign goToMarket adoptionPlan leanBusinessCase minimumViableProduct assessment implementationStep changeInitiative improvementAction",
    "metric",
  ),
  setsOutcome: p("safeRole", "portfolioOutcome artOutcome piOutcome"),
  prioritizes: [
    ...p("portfolio", "investmentStrategy"),
    ...p("investmentHorizon", "epic"),
    ...p("productStrategy", "feature productInnovation"),
  ],
  realizes: p("release goToMarket adoptionPlan minimumViableProduct", "realizedValue"),
  informs: [
    ...p(
      "customerFeedback",
      "productStrategy productVision roadmap productDesign hypothesis goToMarket portfolioOutcome artOutcome improvementAction",
    ),
    ...p(
      "evidence insight metric",
      "leanBusinessCase productStrategy productDesign productInnovation designAlternative assessment improvementAction aiDecision",
    ),
    ...p("evidence insight", "solutionIntent"),
    ...p("assessment", "improvementAction changeInitiative learningPlan coachingPlan"),
    ...p("aiDecision", "aiWorkflow embeddedPolicy"),
  ],
  reviews: [
    ...p(
      "safeEvent",
      "piObjective iterationGoal feature capability solution release integrationPlan risk metric assessment improvementAction",
    ),
    ...p("senseAndRespond teamActivity", "aiDecision customerFeedback evidence insight"),
    ...p("senseAndRespond", "metric"),
    ...p("humanReview", "aiDecision"),
  ],
  organizedAround: [
    ...p("art agileTeam", "product solution operationalValueStream"),
    ...p("developmentValueStream", "product solution"),
    ...p("productDesign", "persona customerJourney"),
    ...p("marketingCampaign goToMarket adoptionPlan", "customer persona"),
  ],
  frames: [
    ...p("intent", "productDesign feature story"),
    ...p("specification", "story solutionComponent systemInterface"),
    ...p("context", "solutionIntent systemModel productDesign"),
    ...p("productVision", "productDesign"),
    ...p("customerJourney", "productDesign"),
  ],
  testsHypothesis: p("minimumViableProduct testCase", "hypothesis"),
  produces: [
    ...p("customerResearch customerDemo", "customerFeedback evidence insight"),
    ...p("testCase assessment", "evidence"),
    ...p("productInnovation", "hypothesis experiment aiPrototype"),
    ...p("productDesign", "designAlternative aiPrototype"),
    ...p("aiPipelineStage deliveryPipelineStage", "release"),
    ...p("teamActivity", "evidence insight experiment"),
    ...p("humanReview", "aiDecision"),
    ...p("senseAndRespond", "aiDecision"),
  ],
  uses: [
    ...p("deliveryPipelineStage devOps", "deploymentEnvironment testCase"),
    ...p("productDesign", "customerResearch"),
    ...p("systemModel", "designAlternative"),
    ...p("aiWorkflow", "aiDecision"),
    ...p("aiAgent", "intent context"),
    ...p("customer", "product solution"),
  ],
  validates: [
    ...p("testCase", "nfr feature story systemInterface solutionComponent complianceRequirement"),
    ...p("evidence", "complianceRequirement supplierDeliverable"),
    ...p("minimumViableProduct", "leanBusinessCase"),
    ...p("assessment", "implementationStep"),
  ],
  mitigates: p("improvementAction complianceRequirement aiDecision", "risk aiRisk"),
};

export const safeDetailEdges: SafeEdge[] = [
  {
    id: "implements",
    label: "Implements",
    category: "Implementation and improvement",
    description:
      "Connect an adoption or product change to the policy, requirement, or plan it carries out.",
    documentation: [
      safeSource("Implementation Roadmap", "implementation-roadmap/"),
      aiImplementation,
    ],
    connections: [
      ...p("implementationStep", "changeInitiative"),
      ...p("changeInitiative", "operatingModel"),
      ...p("systemModel solutionComponent feature enabler", "specification complianceRequirement"),
      ...p("aiWorkflow", "embeddedPolicy"),
    ],
    sources: [],
    targets: [],
  },
  {
    id: "includes",
    label: "Includes",
    category: "Organization and structure",
    description:
      "Describe an explicit part of a solution, strategy, roadmap, integration effort, or pipeline.",
    documentation: [
      safeSource("Solution Intent", "solution-intent/"),
      safeSource("Implementation Roadmap", "implementation-roadmap/"),
      aiImplementation,
      safeSource("AI Innovation Pipeline", "ain-safe-ai-innovation-pipeline"),
      safeSource(
        "Portfolio Outcomes and Investment Strategy",
        "ain-safe-portfolio-outcomes-and-investment-strategy",
      ),
    ],
    connections: [
      ...p("solution", "solutionComponent"),
      ...p("systemModel", "solutionComponent"),
      ...p("implementationRoadmap", "implementationStep"),
      ...p("integratedDelivery", "integrationPlan solutionTrain supplierAgreement"),
      ...p("goToMarket", "goToMarket"),
      ...p("portfolioStrategy", "portfolioOutcome investmentStrategy"),
      ...p("aiInnovationPipeline", "aiWorkflow embeddedPolicy evidence insight sharedPlatform"),
    ],
    sources: [],
    targets: [],
  },
  {
    id: "participatesIn",
    label: "Participates in",
    category: "Roles and responsibilities",
    description:
      "Record participation by a person, customer, team, or train in a collaboration or change activity.",
    documentation: [
      safeSource("PI Planning", "pi-planning/"),
      safeSource("PI Outcome Planning", "ain-safe-pi-outcome-planning"),
      safeSource("Sense and Respond", "ain-safe-sense-and-respond"),
    ],
    connections: [
      ...p(
        "safeRole",
        "safeEvent guidingCoalition communityOfPractice customerResearch piOutcomePlanning senseAndRespond",
      ),
      ...p("aiValueArchitect art", "piOutcomePlanning senseAndRespond"),
      ...p("agileTeam", "piOutcomePlanning senseAndRespond"),
      ...p("agileTeam", "safeEvent teamActivity customerResearch communityOfPractice coachingPlan"),
      ...p("customer", "customerResearch customerDemo"),
    ],
    sources: [],
    targets: [],
  },
  {
    id: "approves",
    label: "Approves",
    category: "Roles and responsibilities",
    description:
      "Identify the role responsible for approving an outcome. This records approval responsibility; it does not grant permission or change the outcome's status.",
    documentation: [safeSource("ART Outcomes", "ain-safe-art-outcomes")],
    connections: p("safeRole", "portfolioOutcome artOutcome piOutcome teamOutcome"),
    sources: [],
    targets: [],
  },
];

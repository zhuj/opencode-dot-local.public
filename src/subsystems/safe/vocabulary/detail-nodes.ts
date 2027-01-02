import { safeSource } from "../docs/catalog.ts";
import { categories } from "./categories.ts";
import { safeNumber, safeSelect, safeText } from "./properties.ts";
import type { SafeNode } from "./types.ts";

function node(
  id: string,
  label: string,
  group: keyof typeof categories,
  path: string,
  description: string,
  properties: NonNullable<SafeNode["properties"]>,
): SafeNode {
  return {
    id,
    label,
    category: categories[group],
    description,
    properties,
    documentation: [safeSource(label, path)],
  };
}

const text = safeText;
const number = safeNumber;
const select = safeSelect;
const lifecycle = select(
  "Status",
  ["Proposed", "Active", "Complete", "Retired"],
  "The current stage of the record in its lifecycle.",
);
const version = text("Version", "Version of the artifact represented by this node.");
const operatingModel = select(
  "Operating model",
  ["Core", "AI-Native"],
  "Select the SAFe operating model this item applies to.",
);
const horizon = text("Planning horizon", "The period covered by this plan or decision.");
const owner = text("Owner", "Person or group accountable for the modeled work or artifact.");

export const safeDetailNodes: SafeNode[] = [
  node(
    "leanGovernance",
    "Lean Governance",
    "portfolio",
    "lean-governance",
    "Operating decisions and guardrails for spending, performance, compliance, and portfolio oversight.",
    {
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      reviewCadence: text(
        "Review cadence",
        "Interval at which the responsible group revisits the record or practice.",
      ),
      decisionRights: text(
        "Decision rights",
        "Who may approve, revise, escalate, or stop portfolio decisions.",
      ),
      owner,
    },
  ),
  node(
    "portfolioKanban",
    "Portfolio Kanban",
    "portfolio",
    "portfolio-flow",
    "System for making the progress, capacity, and decisions of portfolio epics visible from intake through implementation.",
    {
      entryCriteria: text(
        "Entry criteria",
        "Conditions that allow a work item to enter the modeled Kanban flow.",
      ),
      exitCriteria: text(
        "Exit criteria",
        "Conditions needed to complete work in the modeled Kanban flow.",
      ),
      wipLimit: number(
        "Work-in-progress limit",
        "Maximum number of concurrent work items intended for this Kanban flow.",
      ),
    },
  ),
  node(
    "investmentHorizon",
    "Investment Horizon",
    "portfolio",
    "guardrails/",
    "Investment horizon used to balance current needs, emerging opportunities, and future bets.",
    {
      timeRange: text("Time range", "Period during which this investment horizon applies."),
      allocation: number(
        "Target allocation (%)",
        "Planned share of the relevant budget or capacity expressed as a percentage.",
      ),
      rationale: text(
        "Allocation rationale",
        "Why this planning horizon receives the recorded share of capacity.",
      ),
    },
  ),
  node(
    "leanBusinessCase",
    "Lean Business Case",
    "portfolio",
    "epic/",
    "Decision record for a proposed epic, including expected benefits, cost, evidence, and the first increment to validate.",
    {
      hypothesis: text(
        "Benefit hypothesis",
        "Expected benefit whose evidence will influence the epic decision.",
      ),
      estimatedInvestment: number(
        "Estimated investment",
        "Expected spend or budget needed to pursue the proposed epic.",
      ),
      leadingIndicators: text(
        "Leading indicators",
        "Early signals that would suggest the expected benefit is emerging.",
      ),
      decision: text(
        "Funding decision",
        "Whether decision-makers will approve, revise, defer, or stop the investment.",
      ),
    },
  ),
  node(
    "minimumViableProduct",
    "Minimum Viable Product",
    "portfolio",
    "epic/",
    "Smallest usable implementation designed to test an epic’s assumptions and support an investment decision.",
    {
      learningGoal: text(
        "Learning goal",
        "Question to answer or capability to build through the work.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      successCriterion: text(
        "Success criterion",
        "Measure or observation that would show the intended result was achieved.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "enterpriseArchitecture",
    "Enterprise Architecture",
    "portfolio",
    "enterprise-architect/",
    "Portfolio-wide technology direction and architectural coordination that support the evolution of multiple solutions.",
    {
      strategicDirection: text(
        "Technology direction",
        "Shared technology choices and trajectory for the relevant solutions.",
      ),
      practices: text(
        "Architecture practices",
        "Shared practices for design, integration, and technical decisions.",
      ),
      owner,
    },
  ),
  node(
    "referenceArchitecture",
    "Reference Architecture",
    "portfolio",
    "lean-portfolio-management-discipline/enabling-agility-with-enterprise-architecture-competency",
    "Reusable architecture guidance for a domain or class of systems, describing common structures and integration choices.",
    {
      domain: text("Domain", "Area of business or technology where the reference design applies."),
      standards: text(
        "Applicable standards",
        "Standards that guide implementations of this reference design.",
      ),
      version,
    },
  ),
  node(
    "supplierAgreement",
    "Supplier Agreement",
    "system",
    "lean-portfolio-management-discipline/lean-agile-procurement-competency/",
    "Commercial or working agreement that records the relationship, commitments, and ways of collaborating with a supplier.",
    {
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      commercialTerms: text(
        "Commercial terms",
        "Main financial and delivery commitments agreed with the supplier.",
      ),
      reviewCadence: text(
        "Review cadence",
        "Interval at which the responsible group revisits the record or practice.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "supplierDeliverable",
    "Supplier Deliverable",
    "system",
    "supplier/",
    "Supplier contribution whose integration and acceptance can be tracked against plan and solution needs.",
    {
      expectedDate: text(
        "Expected delivery",
        "Date the contribution is expected to be available for integration.",
      ),
      acceptanceCriteria: text(
        "Acceptance criteria",
        "Conditions used to accept the delivered contribution.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "iterationGoal",
    "Iteration Goal",
    "quality",
    "iteration-goals/",
    "Short description of the result a team intends to achieve during an iteration.",
    {
      expectedResult: text(
        "Expected result",
        "Observable effect that should follow this action or condition.",
      ),
      successCriterion: text(
        "Success criterion",
        "Measure or observation that would show the intended result was achieved.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "workAgreement",
    "Working Agreement",
    "organization",
    "team-and-technical-agility-discipline/creating-great-agile-teams-competency/",
    "Team-owned commitments about collaboration, decisions, and the way work flows through the team.",
    {
      agreement: text("Agreement", "Commitments team members make about how they work together."),
      appliesTo: text("Applies to", "People, teams, or work within scope of the agreement."),
      reviewCadence: text(
        "Review cadence",
        "Interval at which the responsible group revisits the record or practice.",
      ),
    },
  ),
  node(
    "definitionOfDone",
    "Definition of Done",
    "quality",
    "built-in-quality/",
    "Shared conditions that must be satisfied before work can be counted as complete in the modeled context.",
    {
      completionCriteria: text(
        "Completion criteria",
        "Observable conditions used to decide whether work is finished.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      version,
    },
  ),
  node(
    "builtInQuality",
    "Built-In Quality",
    "quality",
    "built-in-quality/",
    "Engineering and business practices that help teams prevent quality problems and learn while delivering.",
    {
      practice: text("Practice", "Concrete quality technique adopted by the team or train."),
      qualityGoal: text(
        "Quality goal",
        "Quality characteristic or measurable result that the practice should improve.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
    },
  ),
  node(
    "testCase",
    "Test Case",
    "quality",
    "agile-testing/",
    "Repeatable verification scenario linking a condition or behavior to its expected result and actual observation.",
    {
      scenario: text(
        "Scenario",
        "Starting conditions and actions needed to verify the expected behavior.",
      ),
      expected: text(
        "Expected result",
        "Observable effect that should follow this action or condition.",
      ),
      observed: text(
        "Observed result",
        "Result seen when the team carried out the verification scenario.",
      ),
      version,
    },
  ),
  node(
    "defect",
    "Defect",
    "quality",
    "team-and-technical-agility-discipline/developing-quality-software-competency/",
    "Observed deviation from expected quality or behavior, tracked so that the team can investigate and respond.",
    {
      severity: select(
        "Severity",
        ["Low", "Moderate", "High", "Critical"],
        "Impact of the defect on customer use or solution operation.",
      ),
      reproduction: text(
        "Reproduction steps",
        "Actions needed to see the observed defect under repeatable conditions.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "devOps",
    "DevOps",
    "quality",
    "devops/",
    "Collaborative practices and technical capabilities for building, deploying, operating, and improving a solution.",
    {
      practices: text(
        "Practices",
        "Development and operations practices used in this delivery context.",
      ),
      automation: text(
        "Automation",
        "Repeatable delivery or operational tasks automated by these practices.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
    },
  ),
  node(
    "deploymentEnvironment",
    "Deployment Environment",
    "quality",
    "continuous-deployment/",
    "Operational or pre-production environment used to validate and deploy an increment.",
    {
      kind: select(
        "Environment",
        ["Development", "Test", "Staging", "Production", "Other"],
        "Role the environment plays in development, validation, or operation.",
      ),
      purpose: text(
        "Purpose",
        "Result this record, practice, or environment is intended to support.",
      ),
      owner,
    },
  ),
  node(
    "release",
    "Release",
    "market",
    "release-on-demand/",
    "Availability of a product or solution increment to a defined audience, potentially separate from deployment.",
    {
      releaseDate: text(
        "Release date",
        "Date the increment became available to the intended audience.",
      ),
      scope: text(
        "Release scope",
        "Capabilities, changes, or service coverage made available in this release.",
      ),
      audience: text("Audience", "People expected to use the release or respond to the campaign."),
      version,
      status: lifecycle,
    },
  ),
  node(
    "valueStreamMap",
    "Value Stream Map",
    "organization",
    "value-stream-management/",
    "Record of steps, delays, and information flow used to understand how value travels through a stream.",
    {
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      state: select(
        "Map state",
        ["Current", "Future"],
        "Whether the value-stream map describes current or target operation.",
      ),
      leadTime: number("Lead time", "Elapsed time for work to travel through the mapped stream."),
      timeUnit: text("Time unit", "Duration unit used for lead time, such as hours or days."),
      bottleneck: text(
        "Bottleneck",
        "Step, queue, or dependency currently limiting end-to-end flow.",
      ),
    },
  ),
  node(
    "productStrategy",
    "Product Strategy",
    "product",
    "product-development-flow-discipline/",
    "Product choices about where to create value, for whom, and how to use evidence and investment to pursue that direction.",
    {
      market: text("Market", "Part of the market the product strategy prioritizes."),
      differentiation: text(
        "Differentiation",
        "Characteristics that make the offer preferable to available alternatives.",
      ),
      valueProposition: text(
        "Value proposition",
        "Benefits offered to the target customers or users.",
      ),
      horizon,
    },
  ),
  node(
    "persona",
    "Persona",
    "product",
    "design-thinking/",
    "Research-based representation of a customer or user group with a reason to use the product.",
    {
      segment: text(
        "Customer segment",
        "Customer group whose needs and behavior the persona represents.",
      ),
      needs: text("Needs", "Problems to address or goals the persona wants to accomplish."),
      context: text("Context of use", "Conditions in which this persona would use the product."),
    },
  ),
  node(
    "customerJourney",
    "Customer Journey",
    "product",
    "design-thinking/",
    "Representation of experiences and touchpoints through which a customer pursues a goal.",
    {
      goal: text("Customer goal", "What the customer seeks to achieve across the journey."),
      touchpoints: text(
        "Touchpoints",
        "Interactions that mark how the customer moves through the journey.",
      ),
      friction: text(
        "Friction or unmet needs",
        "Places where the customer struggles or needs additional support.",
      ),
    },
  ),
  node(
    "customerResearch",
    "Customer Research",
    "product",
    "product-development-flow-discipline/harnessing-customer-feedback-competency",
    "Structured inquiry into customer needs and product behavior, producing observations a team can use.",
    {
      researchQuestion: text(
        "Research question",
        "Question about the customer or product that the research should answer.",
      ),
      method: text("Method", "Approach used to gather, assess, or interpret the observations."),
      observationDate: text(
        "Observation date",
        "Date when the underlying observation was collected.",
      ),
    },
  ),
  node(
    "customerFeedback",
    "Customer Feedback",
    "product",
    "feedback",
    "Observation or response from customers used to improve an offering, test a hypothesis, or revise a plan.",
    {
      channel: text("Feedback channel", "How the customer observation was obtained or reported."),
      observation: text(
        "Observation",
        "What a customer said or did, with enough context to guide follow-up.",
      ),
      observationDate: text(
        "Observation date",
        "Date when the underlying observation was collected.",
      ),
      action: text("Follow-up action", "Response to pursue based on the observation or feedback."),
    },
  ),
  node(
    "productDesign",
    "Product Design",
    "product",
    "product-development-flow-discipline/integrating-product-design-competency",
    "Design intent and decisions that connect a customer problem to the desired product experience.",
    {
      experienceGoal: text(
        "Experience goal",
        "Outcome the proposed experience should enable for the customer.",
      ),
      constraints: text(
        "Design constraints",
        "Limits and trade-offs that shape the proposed experience.",
      ),
      version,
    },
  ),
  node(
    "designAlternative",
    "Design Alternative",
    "system",
    "set-based-design/",
    "Candidate design kept available until evidence and trade-offs support a selection.",
    {
      assumptions: text(
        "Assumptions",
        "Conditions that need to hold for the design choice to work.",
      ),
      tradeoffs: text(
        "Trade-offs",
        "Competing benefits, risks, or constraints that affect this option.",
      ),
      status: select(
        "Status",
        ["Exploring", "Selected", "Deferred", "Discarded"],
        "Current status of the design alternative in the selection process.",
      ),
    },
  ),
  node(
    "productInnovation",
    "Product Innovation",
    "product",
    "product-innovation/",
    "Exploration of ways to create new customer or business value through ideas, testing, and learning.",
    {
      opportunity: text(
        "Opportunity",
        "Problem or possibility that motivates exploration and learning.",
      ),
      learningGoal: text(
        "Learning goal",
        "Question to answer or capability to build through the work.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "marketingCampaign",
    "Marketing Campaign",
    "market",
    "team-and-technical-agility-discipline/marketing-with-agility-competency",
    "Coordinated marketing work with a target audience, intended result, and observable measures.",
    {
      audience: text("Audience", "People expected to use the release or respond to the campaign."),
      message: text("Message", "Main point or offer the campaign communicates to its audience."),
      channel: text("Channel", "Medium used to reach the intended audience and gather response."),
      purpose: text(
        "Intended result",
        "Business, customer, or organizational effect the work should achieve.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "goToMarket",
    "Go-to-Market",
    "market",
    "ain-safe-go-to-market/",
    "Market strategy or launch cycle for helping customers realize value from a released product and observing the result.",
    {
      kind: select(
        "Go-to-market scope",
        ["Strategy", "Cycle"],
        "Use strategy for durable market choices or cycle for a release-specific effort.",
      ),
      launchGoal: text(
        "Launch goal",
        "Change the launch should achieve for the product and its users.",
      ),
      targetMarket: text(
        "Target market",
        "Customer group and market context prioritized for the launch.",
      ),
      readiness: text(
        "Market readiness",
        "Preparedness of customers, support, and channels for the launch.",
      ),
      activation: text("Value activation", "How customers will discover the value of the release."),
      timeToValue: text(
        "Time to value",
        "Expected time between adoption and first measurable customer benefit.",
      ),
      successCriteria: text(
        "Success criteria",
        "Observable conditions used to judge whether the launch succeeded.",
      ),
      owner,
    },
  ),
  node(
    "adoptionPlan",
    "Adoption Plan",
    "market",
    "ain-safe-go-to-market/",
    "Activities that help a defined group discover, start using, and benefit from a product or change.",
    {
      audience: text("Audience", "People expected to use the release or respond to the campaign."),
      activities: text(
        "Enablement activities",
        "Activities such as onboarding or training that help users adopt the product.",
      ),
      adoptionGoal: text(
        "Adoption goal",
        "Desired increase in usage or value for the target audience.",
      ),
      horizon,
    },
  ),
  node(
    "solutionComponent",
    "Solution Component",
    "system",
    "large-solution-integration-and-delivery-discipline/lean-systems-engineering-competency",
    "Part of a larger solution with a defined responsibility or contribution to system behavior.",
    {
      responsibility: text(
        "Responsibility",
        "Part of the overall solution behavior provided by this component.",
      ),
      maturity: text(
        "Maturity",
        "Current integration, verification, or release readiness of the component.",
      ),
      version,
    },
  ),
  node(
    "solutionIntent",
    "Solution Intent",
    "system",
    "solution-intent/",
    "Evolving record of a solution’s desired and current behavior, key design choices, and supporting evidence.",
    {
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      currentBehavior: text(
        "Current behavior",
        "How the solution currently behaves in the modeled scope.",
      ),
      desiredBehavior: text(
        "Desired behavior",
        "Behavior the solution or organization should exhibit in the stated context.",
      ),
      version,
    },
  ),
  node(
    "systemModel",
    "System Model",
    "system",
    "model-based-systems-engineering/",
    "Model used to reason about the structure, behavior, requirements, or verification of a system.",
    {
      viewpoint: text(
        "Viewpoint",
        "System perspective represented, such as structure, behavior, or requirements.",
      ),
      modelReference: text(
        "Model reference",
        "Identifier or location of the system model used as evidence.",
      ),
      version,
    },
  ),
  node(
    "systemInterface",
    "System Interface",
    "system",
    "model-based-systems-engineering/",
    "Boundary and interactions through which collaborating system components exchange information, materials, or services.",
    {
      protocol: text(
        "Protocol or interchange",
        "How information, materials, or services cross the component boundary.",
      ),
      contract: text(
        "Interface contract",
        "Agreed behavior, data, or constraints at the component boundary.",
      ),
      version,
    },
  ),
  node(
    "integrationPlan",
    "Integration Plan",
    "system",
    "coordinate-and-deliver/",
    "Plan for bringing distributed contributions together, managing dependencies, and assessing an integrated increment.",
    {
      sequence: text(
        "Integration sequence",
        "Order in which dependencies and contributions come together.",
      ),
      readinessCriteria: text(
        "Readiness criteria",
        "Conditions to meet before contributions are ready to integrate.",
      ),
      owner,
      status: lifecycle,
    },
  ),
  node(
    "complianceRequirement",
    "Compliance Requirement",
    "system",
    "compliance/",
    "External or internal obligation that requires implementation and evidence across the product or solution lifecycle.",
    {
      authority: text(
        "Source authority",
        "Regulator, standard, contract, or policy that imposes the obligation.",
      ),
      obligation: text(
        "Obligation",
        "Behavior, control, or result required by the source authority.",
      ),
      evidenceNeeded: text(
        "Evidence needed",
        "Records used to demonstrate that the obligation has been met.",
      ),
      reviewDate: text("Review date", "Date on which the obligation will next be reviewed."),
    },
  ),
  node(
    "integratedDelivery",
    "Coordinate and Deliver",
    "system",
    "coordinate-and-deliver/",
    "Coordination of larger initiatives where multiple delivery groups must align and integrate their work.",
    {
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      coordination: text(
        "Coordination approach",
        "How the delivery groups synchronize plans and integrate their work.",
      ),
      cadence: text("Cadence", "Frequency with which the group meets or coordinates work."),
    },
  ),
  node(
    "operatingModel",
    "Operating Model",
    "leadership",
    "customizing-safe",
    "Description of how an organization arranges decisions, responsibilities, and work to deliver value in its context.",
    {
      operatingModel,
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
      adaptation: text(
        "Local adaptation",
        "Change made to fit the practices, structures, or needs of the organization.",
      ),
      reviewCadence: text(
        "Review cadence",
        "Interval at which the responsible group revisits the record or practice.",
      ),
    },
  ),
  node(
    "leanAgileMindset",
    "Lean-Agile Mindset",
    "leadership",
    "lean-agile-mindset",
    "Lean and Agile ways of thinking that guide behavior, decisions, learning, and work across the organization.",
    {
      practice: text(
        "Observed practice",
        "Behavior or decision observed in the current organizational context.",
      ),
      behavior: text(
        "Desired behavior",
        "Behavior the solution or organization should exhibit in the stated context.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
    },
  ),
  node(
    "coreValue",
    "SAFe Core Value",
    "leadership",
    "safe-core-values",
    "Core value made concrete by recording a behavior or decision that puts it into practice.",
    {
      kind: select(
        "Core value",
        ["Alignment", "Transparency", "Respect for people", "Relentless improvement"],
        "Framework value put into practice by the recorded behavior.",
      ),
      behavior: text(
        "Observable behavior",
        "Action that would demonstrate the selected value in practice.",
      ),
    },
  ),
  node(
    "leanAgilePrinciple",
    "Lean-Agile Principle",
    "leadership",
    "safe-lean-agile-principles",
    "A SAFe Lean-Agile principle referenced by an organizational decision or practice.",
    {
      number: number(
        "Principle number",
        "Number of the principle in the linked framework article.",
      ),
      application: text(
        "Application",
        "How the principle informed a specific practice or decision.",
      ),
    },
  ),
  node(
    "implementationRoadmap",
    "Implementation Roadmap",
    "adoption",
    "implementation-roadmap/",
    "Organizational adoption plan for introducing and evolving a Core or AI-Native way of working.",
    {
      operatingModel,
      horizon,
      currentFocus: text(
        "Current focus",
        "Priority that guides the current period of implementation work.",
      ),
      owner,
    },
  ),
  node(
    "implementationStep",
    "Implementation Step",
    "adoption",
    "implementation-roadmap/",
    "Step on an adoption roadmap with intended results, accountable participants, and observable progress.",
    {
      operatingModel,
      phase: select(
        "Published phase or step",
        [
          "Go SAFe",
          "Train Lean-Agile Change Agents",
          "Train Executives, Managers, and Leaders",
          "Create a Lean-Agile Center of Excellence",
          "Organize Around Value",
          "Create the Implementation Plan",
          "Prepare for ART Launch",
          "Train Teams and Launch ART",
          "Coach ART Execution",
          "Launch More ARTs and Value Streams",
          "Enhance the Portfolio",
          "Accelerate",
          "Align to Outcomes",
          "Set Priorities",
          "Launch AI-Native ARTs",
          "Measure Performance",
          "Amplify ROI",
          "Local step",
        ],
        "Select a phase from the chosen operating model or use a local step for a tailored adoption plan.",
      ),
      outcome: text(
        "Intended result",
        "Business, customer, or organizational effect the work should achieve.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "changeInitiative",
    "Change Initiative",
    "adoption",
    "leadership-and-culture-discipline/leading-change-competency",
    "Organizational effort to adopt or improve ways of working, with a shared case for change and observable progress.",
    {
      caseForChange: text(
        "Case for change",
        "Problem or opportunity that motivates the change initiative.",
      ),
      intendedResult: text(
        "Intended result",
        "Business, customer, or organizational effect the work should achieve.",
      ),
      sponsor: text(
        "Sponsor",
        "Person or group that backs the change and helps resolve obstacles.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "guidingCoalition",
    "Guiding Coalition",
    "leadership",
    "leadership-and-culture-discipline/",
    "People who build support, align decisions, and guide an organizational change.",
    {
      charter: text(
        "Charter",
        "Purpose, decision rights, and responsibilities agreed for the group.",
      ),
      sponsor: text(
        "Sponsor",
        "Person or group that backs the change and helps resolve obstacles.",
      ),
      scope: text("Scope", "People, work, systems, or decisions covered by the record."),
    },
  ),
  node(
    "leanAgileCenterOfExcellence",
    "Lean-Agile Center of Excellence",
    "leadership",
    "leadership-and-culture-discipline/",
    "Group that enables the adoption and continuous improvement of Lean-Agile practices across the organization.",
    {
      charter: text(
        "Charter",
        "Purpose, decision rights, and responsibilities agreed for the group.",
      ),
      supportScope: text(
        "Support scope",
        "Organizations, teams, and practices the center is responsible for supporting.",
      ),
      owner,
    },
  ),
  node(
    "communityOfPractice",
    "Community of Practice",
    "leadership",
    "communities-of-practice/",
    "Group of people developing their expertise through shared practice, learning, and collaboration.",
    {
      domain: text(
        "Practice domain",
        "Area of professional practice that the community develops together.",
      ),
      purpose: text(
        "Purpose",
        "Result this record, practice, or environment is intended to support.",
      ),
      cadence: text("Cadence", "Frequency with which the group meets or coordinates work."),
    },
  ),
  node(
    "assessment",
    "Assessment",
    "adoption",
    "measure-and-grow/",
    "Observation of current competency, practices, or results that can inform a plan for improvement.",
    {
      scope: text(
        "Assessment scope",
        "Teams, outcomes, or practices covered by these observations.",
      ),
      method: text("Method", "Approach used to gather, assess, or interpret the observations."),
      findings: text("Findings", "Key observations and conclusions from the assessment."),
      assessedOn: text(
        "Assessment date",
        "Date on which the stated observations were collected or reviewed.",
      ),
    },
  ),
  node(
    "improvementAction",
    "Improvement Action",
    "adoption",
    "inspect-and-adapt/",
    "Concrete action identified from feedback, a review, or an assessment to improve how value is delivered.",
    {
      problem: text(
        "Problem",
        "Observed condition that interferes with delivery or an intended outcome.",
      ),
      countermeasure: text(
        "Countermeasure",
        "Specific change intended to address the observed problem.",
      ),
      successCriterion: text(
        "Success criterion",
        "Measure or observation that would show the intended result was achieved.",
      ),
      status: lifecycle,
    },
  ),
  node(
    "learningPlan",
    "Learning Plan",
    "adoption",
    "leadership-and-culture-discipline/transforming-people-development-competency/",
    "Plan connecting workforce or team learning needs to goals, practice, and evidence of skill development.",
    {
      capability: text(
        "Capability",
        "Knowledge or skill that participants will develop and practice.",
      ),
      learningGoal: text(
        "Learning goal",
        "Question to answer or capability to build through the work.",
      ),
      activities: text(
        "Learning activities",
        "Practice, instruction, or feedback that supports the learning goal.",
      ),
      horizon,
    },
  ),
  node(
    "coachingPlan",
    "Coaching Plan",
    "adoption",
    "coaching-flow/",
    "Agreed coaching focus, activities, and feedback for improving a team or organizational practice.",
    {
      focus: text(
        "Coaching focus",
        "Practice, team behavior, or outcome the coaching should improve.",
      ),
      activities: text("Activities", "Actions the coalition or coach intends to carry out."),
      successCriterion: text(
        "Success criterion",
        "Measure or observation that would show the intended result was achieved.",
      ),
      owner,
    },
  ),
  node(
    "agileManagementTeam",
    "Agile Management Team",
    "leadership",
    "leadership-and-culture-discipline/operating-agile-management-teams-competency",
    "Management team that makes its work visible, inspects results, and adapts organizational priorities.",
    {
      remit: text("Remit", "Organizational responsibilities delegated to the management team."),
      cadence: text(
        "Review cadence",
        "Interval at which the responsible group revisits the record or practice.",
      ),
      decisions: text("Decision scope", "Types of decisions that the management team may make."),
    },
  ),
  node(
    "aiEmpoweredAgility",
    "AI-Empowered Agility",
    "adoption",
    "ai-empowered-agility",
    "Practice of augmenting Lean-Agile work with AI while retaining human judgment, accountability, and purpose.",
    {
      opportunity: text(
        "Opportunity",
        "Problem or possibility that motivates exploration and learning.",
      ),
      humanContribution: text(
        "Human contribution",
        "Judgment, accountability, or creative work retained by people.",
      ),
      successCriterion: text(
        "Success criterion",
        "Measure or observation that would show the intended result was achieved.",
      ),
    },
  ),
  node(
    "teamActivity",
    "AI-Native Team Activity",
    "organization",
    "ain-safe-ai-native-teams",
    "Continuous team activity for aligning on work, sensing new information, or responding to what was learned.",
    {
      kind: select(
        "Activity",
        ["Align", "Sense", "Respond"],
        "Kind of continuous activity the AI-Native team uses to adapt its work.",
      ),
      trigger: text("Trigger", "Signal or event that prompts the team to start this activity."),
      decision: text(
        "Decision or adjustment",
        "Decision or next action produced by the team activity.",
      ),
    },
  ),
  node(
    "aiDecision",
    "AI Decision Record",
    "governance",
    "ain-safe-ai-governance-and-ethics",
    "Traceable decision made about AI-enabled work, including the responsible person, rationale, and evidence.",
    {
      decision: text("Decision", "Decision reached and whether it changes the planned work."),
      rationale: text(
        "Rationale",
        "Evidence and reasoning that explain why the decision was made.",
      ),
      author: text("Accountable person", "Person responsible for the decision and its follow-up."),
      date: text("Decision date", "Date the person or group made the recorded decision."),
    },
  ),
];

export const aiImplementation = safeSource(
  "AI-Native SAFe Implementation Roadmap",
  "ai-native-safe-implementation-roadmap/",
);
for (const type of safeDetailNodes) {
  if (type.id === "implementationRoadmap" || type.id === "implementationStep")
    type.documentation?.push(aiImplementation);
  if (type.id === "release")
    type.documentation?.push(safeSource("Go-to-Market", "ain-safe-go-to-market/"));
}

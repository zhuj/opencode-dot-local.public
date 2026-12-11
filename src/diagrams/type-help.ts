import {
  type DocumentationLink,
  type EdgeType,
  isDocumentationUrl,
  type NodeType,
  type Properties,
  type PropertySpec,
} from "./contracts.js";
import { isDotLocalSourceType } from "./dot-local/catalog.js";
import { isDfdDataFlow } from "./packs/dfd.js";

export interface HelpContent {
  title: string;
  summary: string;
  details: string[];
  links: DocumentationLink[];
  badge?: string;
}

type HelpType = NodeType | EdgeType;
type Kind = "node" | "edge";

const archimateSpec: DocumentationLink = {
  label: "The Open Group · ArchiMate 4 Specification",
  url: "https://publications.opengroup.org/c260",
};
const safeKnowledge: DocumentationLink = {
  label: "Scaled Agile · SAFe Knowledge Base",
  url: "https://framework.scaledagile.com/safe-knowledge-base",
};

const archimateNodes: Record<string, readonly [summary: string, example: string]> = {
  role: [
    "A responsibility or capacity that an active structure element takes on.",
    "Model the claims reviewer responsibility separately from the team or application assigned to it.",
  ],
  collaboration: [
    "Two or more active structure elements working together toward shared behavior.",
    "Model a joint claims operation when several teams or systems collectively perform the work.",
  ],
  path: [
    "A connection through which active structure elements can exchange information, energy, or material.",
    "Use a Path for the connection itself. Its physical or technical implementation can realize it.",
  ],
  service: [
    "Behavior made available to an external consumer through a defined point of access.",
    "Use Serving to show what consumes the service and Realization to show what implements it.",
  ],
  process: [
    "Behavior organized as a sequence of steps that produces a result.",
    "Model claims intake as a process when the order of validation, assessment, and recording matters.",
  ],
  function: [
    "Behavior grouped by a shared responsibility, competency, resource, or other organizing criterion.",
    "Model underwriting as a function when the scope of work matters more than a step-by-step sequence.",
  ],
  event: [
    "An occurrence or change of state that affects behavior.",
    "Use a claim received event to show what starts or changes a process through Triggering.",
  ],
  grouping: [
    "A collection of model concepts organized around a common characteristic or purpose.",
    "Use a grouping to collect concepts for an architectural concern, such as components in a migration scope.",
  ],
  location: [
    "A physical or conceptual place where structure resides or behavior occurs.",
    "Use a location for a region or logical site that several facilities, actors, or processes share.",
  ],
  businessActor: [
    "An organization, organizational unit, person, or other entity capable of performing business behavior.",
    "Assign an actor, such as the claims department, to a Role when one actor can assume several responsibilities.",
  ],
  businessInterface: [
    "A point of access through which a business service is offered.",
    "Model the customer help desk as the point through which customers access support.",
  ],
  businessObject: [
    "A domain concept used by business behavior.",
    "Model a claim or policy as a business concept. A Data Object can represent its structured application data.",
  ],
  product: [
    "A coherent offering assembled from services and other components for customers.",
    "Model the insurance offering and relate it to the services that fulfill the offer.",
  ],
  applicationComponent: [
    "A modular, replaceable part of an application that encapsulates its behavior and data.",
    "Use a component for a claims administration application and describe its exposed behavior through services.",
  ],
  applicationInterface: [
    "A point of access through which application behavior can be consumed.",
    "Model a claims API as the access point for an application service.",
  ],
  dataObject: [
    "Data structured for automated processing by applications.",
    "Model a stored claim record and use Access to show which behavior reads or writes it.",
  ],
  node: [
    "A computational or physical resource that hosts or carries other computational or physical resources.",
    "Model a runtime host that carries deployable Artifacts.",
  ],
  device: [
    "A physical computing resource that provides processing or storage.",
    "Use a server or workstation as a device when the hardware itself matters to the architecture.",
  ],
  systemSoftware: [
    "Software that provides the environment for deploying, storing, running, or using other software or data.",
    "Use an operating system or application runtime when showing what supports execution.",
  ],
  technologyInterface: [
    "A point of access through which technology behavior or capabilities are exposed.",
    "Use an interface for an infrastructure service endpoint consumed by an application.",
  ],
  communicationNetwork: [
    "Connected physical or logical infrastructure that carries communication signals or data.",
    "Model the network that realizes a communication Path between sites.",
  ],
  distributionNetwork: [
    "Connected physical infrastructure used to move material or energy.",
    "Model an electricity grid or logistics network through which physical resources move.",
  ],
  equipment: [
    "A physical machine, tool, or instrument used in operational activity.",
    "Model a packaging machine or production tool when describing a physical operation.",
  ],
  facility: [
    "A physical structure or environment that houses equipment, people, materials, or operations.",
    "Model a distribution center as a facility within a broader Location.",
  ],
  artifact: [
    "A concrete piece of data or software produced or used during development, deployment, or operation.",
    "Model a deployment package or executable that realizes an Application Component.",
  ],
  material: [
    "Tangible matter or goods used, transformed, or moved by an operation.",
    "Represent raw inputs, work in progress, or packaged goods moving through a physical process.",
  ],
  resource: [
    "An asset controlled by, or available to, a person or organization to achieve an aim.",
    "Model the experts, information, or equipment that a Capability draws on.",
  ],
  capability: [
    "An ability that an organization, person, or system possesses or seeks to build.",
    "Use a capability to describe what can be done, such as fraud detection, independently of the current workflow.",
  ],
  valueStream: [
    "A sequence of value-creating activities that yields a result of value to a stakeholder.",
    "Use stages to show how a claim progresses from submission to settlement from a customer perspective.",
  ],
  courseOfAction: [
    "An approach or plan for using capabilities and resources to achieve a goal.",
    "Use a course of action to model a strategic choice such as standardizing claims intake.",
  ],
  stakeholder: [
    "A person, group, or organization with an interest in the effects of an architecture.",
    "Connect stakeholders to their drivers or goals to make the reasons for architectural decisions traceable.",
  ],
  driver: [
    "An internal or external condition that motivates an organization to define goals or change.",
    "Model a change in regulation or customer demand as a reason the architecture must respond.",
  ],
  assessment: [
    "A judgment about a situation in relation to a driver.",
    "Model a finding such as high manual effort when analyzing the pressure to reduce processing time.",
  ],
  goal: [
    "An intention or desired future state.",
    "Use a goal such as faster settlement, then link requirements and outcomes to that intention.",
  ],
  outcome: [
    "A result or consequence brought about by a change, action, or state of affairs.",
    "Record the achieved or expected effect, such as a two-day reduction in processing time.",
  ],
  principle: [
    "A general rule or enduring guideline for how solutions should be designed or governed.",
    "Model a reusable policy such as collecting information once, then trace its specific requirements.",
  ],
  requirement: [
    "A specific need or condition that the architecture or solution should satisfy.",
    "Use a requirement to trace a verifiable need to the element that fulfills it.",
  ],
  meaning: [
    "The interpretation or significance that a stakeholder gives to a concept.",
    "Record what an information item represents to the people or groups using it.",
  ],
  value: [
    "The usefulness, importance, or worth that a stakeholder gives to something.",
    "Use Value to describe the benefit a stakeholder associates with an outcome or offering.",
  ],
  workPackage: [
    "A bounded collection of implementation actions directed toward defined results.",
    "Model a migration work package and relate it to the Deliverables it produces.",
  ],
  deliverable: [
    "A clearly identified result produced by implementation or migration work.",
    "Represent an approved rollout plan or an implemented configuration as a deliverable.",
  ],
  plateau: [
    "A relatively stable architecture state that exists for a period of time.",
    "Model a baseline, transition, or target state and group the elements that characterize it.",
  ],
  andJunction: [
    "A connector that combines segments of a single relationship type with conjunctive meaning.",
    "Use AND when all connected alternatives participate. The ordinary endpoints must be compatible with the relationship type.",
  ],
  orJunction: [
    "A connector that combines segments of a single relationship type with disjunctive meaning.",
    "Use OR when one or more connected alternatives can participate. The ordinary endpoints must be compatible with the relationship type.",
  ],
};

interface EdgeMeaning {
  phrase: string;
  detail: string;
  summary?: string;
}

const archimateEdges: Record<string, EdgeMeaning> = {
  composition: {
    phrase: "is composed of",
    summary: "A strong whole–part relationship from a composite to a constituent part.",
    detail: "Start at the whole. A part can have one effective composition owner in this model.",
  },
  aggregation: {
    phrase: "aggregates",
    summary:
      "A whole–part relationship from a collection to a member that can exist independently.",
    detail:
      "Start at the aggregate and end at the member. The member can participate in multiple aggregates.",
  },
  assignment: {
    phrase: "is assigned to",
    summary:
      "An allocation of responsibility, performance, storage, or execution from an active structure element.",
    detail:
      "Start at the actor, component, or other active structure element that takes on the role, performs the behavior, or hosts the target.",
  },
  realization: {
    phrase: "realizes",
    summary:
      "An implementation or fulfillment relationship from a concrete element to the concept it makes real.",
    detail:
      "Start at the implementation and end at the service, requirement, Path, or other concept it fulfills.",
  },
  serving: {
    phrase: "provides functionality to",
    summary: "Provision of functionality from a provider to a consumer.",
    detail: "Start at the provider, such as a Service, and end at the consumer that uses it.",
  },
  access: {
    phrase: "accesses",
    summary: "Use of a passive structure element by behavior or active structure.",
    detail:
      "Start at the accessor and end at the object or resource accessed. Read, write, and read/write convey information movement.",
  },
  influence: {
    phrase: "influences",
    summary: "An effect on a motivation element, such as a goal, outcome, or requirement.",
    detail:
      "Start at the factor exerting the influence and end at the affected concept. A strength or sign can qualify the effect.",
  },
  association: {
    phrase: "is associated with",
    summary:
      "A general connection between concepts when a more specific ArchiMate relationship is unavailable or unsuitable.",
    detail:
      "Undirected association expresses a connection. Directed association gives the connection a source and target.",
  },
  triggering: {
    phrase: "triggers",
    summary:
      "A temporal or causal relationship from an initiating element to the one that follows.",
    detail: "Start at the event or behavior that precedes or initiates the target.",
  },
  flow: {
    phrase: "transfers information or material to",
    summary: "A transfer from a sender to a receiver, such as information, goods, or money.",
    detail:
      "Start at the sender and end at the receiver. Name the flow when the thing transferred matters.",
  },
  specialization: {
    phrase: "is a specialization of",
    summary: "A type relationship from a more specific concept to its general form.",
    detail:
      "Start at the specialized element and end at the general element whose characteristics it shares.",
  },
};

const localNodes: Record<string, Record<string, readonly [summary: string, detail: string]>> = {
  universal: {
    concept: [
      "A model object with a general-purpose type.",
      "Use a Concept for an idea, object, or term that does not need a system-specific vocabulary.",
    ],
    view: [
      "A reference that opens another saved view or All model in this model.",
      "The reference is shared. Place it in multiple views to provide navigation to the same destination.",
    ],
    annotation: [
      "A shared note that provides context for model objects.",
      "Enter its note text and add Annotates relationships from it to the objects it explains. Each appearance shows the shared note.",
    ],
  },
  structree: {
    folder: [
      "A container that organizes related knowledge or delivery objects.",
      "Connect the folder to its contents with Contains. Containment forms a forest.",
    ],
    record: [
      "A durable item of structured project knowledge.",
      "Use Details to capture the record’s substance and trace it to related evidence or decisions.",
    ],
    memory: [
      "A retained project insight or fact that may be useful in later work.",
      "Use Details to record the observation and any context needed to apply it.",
    ],
    feature: [
      "A deliverable area of behavior or project capability.",
      "Trace delivery tasks and verification tests to the feature, and capture particular situations as Scenarios.",
    ],
    scenario: [
      "A concrete situation or example of the behavior a project intends to support.",
      "Record the relevant setup, action, and expected result in Details.",
    ],
    task: [
      "A unit of delivery work with a status.",
      "Link the task to the Feature or Scenario it implements to preserve the reason for the work.",
    ],
    test: [
      "A check or item of verification evidence.",
      "Use Covers to link the test to the Feature or Scenario whose behavior it verifies.",
    ],
  },
  mindmap: {
    topic: [
      "An idea or heading in a mind map.",
      "Connect a broad topic to its subtopics with Parent of relationships. Top-level topics can start separate branches.",
    ],
  },
  dependencies: {
    task: [
      "A piece of work in a dependency plan.",
      "Record its current status and connect it to prerequisites using Depends on.",
    ],
    milestone: [
      "A significant point or completion criterion in the plan.",
      "Connect the milestone to work it requires, or make it a prerequisite of the work that follows it.",
    ],
  },
};

const localEdges: Record<string, Record<string, EdgeMeaning>> = {
  universal: {
    relates: {
      phrase: "relates to",
      detail:
        "Use this undirected relationship for a connection that has the same meaning in either direction.",
    },
    "depends-on": {
      phrase: "depends on",
      detail:
        "Start at the object that relies on something and end at the prerequisite. The objects can come from different systems.",
    },
    custom: {
      phrase: "links to",
      detail:
        "Enter a short verb phrase that reads from the source to the target, such as “documents” or “replaces”.",
    },
    annotates: {
      phrase: "annotates",
      detail: "Start at a Universal Annotation and end at the object the note explains.",
    },
  },
  structree: {
    contains: {
      phrase: "contains",
      summary: "A containment relationship from a Folder to one of its contents.",
      detail:
        "Start at the folder and end at the item inside it. Each item has at most one containing folder.",
    },
    implements: {
      phrase: "implements",
      summary: "A trace from delivery work to the behavior it implements.",
      detail: "Start at the task and end at the Feature or Scenario the work fulfills.",
    },
    covers: {
      phrase: "verifies",
      summary: "A trace from a verification test to the behavior it checks.",
      detail: "Start at the test and end at the Feature or Scenario it covers.",
    },
    "traces-to": {
      phrase: "traces to",
      summary:
        "A reference from one Structree object to related project knowledge, work, or evidence.",
      detail:
        "Start at the record that needs traceability and end at the relevant context or evidence.",
    },
  },
  mindmap: {
    parent: {
      phrase: "is the parent of",
      detail:
        "Start at the broader topic and end at its more specific subtopic. The resulting topic hierarchy forms a forest.",
    },
  },
  dependencies: {
    dependsOn: {
      phrase: "depends on",
      detail:
        "Start at the blocked item and end at the task or milestone that must be satisfied first. Prerequisites form an acyclic graph.",
    },
  },
};

const safeNodes: Record<string, string> = {
  enterprise:
    "Use this as the starting point for the portfolios that carry out the enterprise’s mission.",
  portfolio:
    "Group value streams with common investment decisions and show the strategy, vision and backlog that guide them.",
  portfolioStrategy:
    "Link strategic themes to the portfolio strategy so investment choices can be traced to enterprise direction.",
  portfolioVision:
    "Describe a future state with a shared investment horizon, and use it to compare proposed changes.",
  strategicTheme:
    "Link the theme to items or objectives aligned to it and to key results that measure it.",
  leanBudget:
    "Record the funding amount, period, and allocation, and trace the budget to the value streams receiving it.",
  budgetGuardrail:
    "Record the policy and its review cadence, and link it to the budget, value stream, or epic it governs.",
  developmentValueStream:
    "Start with what triggers the work and the value delivered, then connect the delivery organizations that develop the solution.",
  operationalValueStream:
    "Start with the trigger and follow the flow until the customer receives a result.",
  customer:
    "Describe the recipient’s segment and need to clarify whose problem the solution should address.",
  product:
    "Record the customer problem and value proposition so development work can be traced back to the offering.",
  solution:
    "Use this for the thing delivered, and link it to the operational value stream it supports.",
  roadmap:
    "Use scheduled milestones and a review date to record a forecast that can evolve as conditions change.",
  milestone:
    "Record a target date and the exit criteria that indicate whether this point has been reached.",
  solutionTrain:
    "Use this when several ARTs or suppliers must synchronize around one large solution.",
  art: "Connect the train to its teams, backlog, development value stream, and Planning Intervals.",
  agileTeam:
    "Record the working method and available capacity, then link the team to its backlog and outputs.",
  portfolioBacklog:
    "Track approved or candidate portfolio epics and enablers as their investment decisions progress.",
  solutionTrainBacklog:
    "Connect the train’s capabilities and enablers to the backlog that orders them.",
  artBacklog: "Show the features and enablers the ART considers or plans to deliver.",
  teamBacklog:
    "Track stories and team-level enablers in the backlog the team uses to plan delivery.",
  epic: "Describe the expected benefit and minimum viable product to support a decision about further investment.",
  capability:
    "Use this for behavior that can require several ARTs and that can be decomposed into Features.",
  feature:
    "Capture a benefit hypothesis and acceptance criteria, and connect the feature to its smaller Stories.",
  story:
    "Capture the user, need and benefit, or describe an enabling story with testable acceptance criteria.",
  enabler:
    "Record the kind and scope of enabling work, then link it to the delivery or capability it makes possible.",
  nfr: "State the quality attribute, measurable threshold, and verification method. Link it to items subject to the constraint.",
  pi: "Record the dates and capacity for a train’s shared timebox and link its iterations and objectives.",
  iteration:
    "Use this timebox to connect team work, events, or milestones to the enclosing Planning Interval.",
  piObjective:
    "State the outcome for the timebox and record planned and actual business value separately.",
  risk: "Describe its likelihood, impact, and response. Link it to the work or goal it could affect.",
  safeEvent:
    "Choose the specific event kind and record its date and purpose to show where feedback or decisions occur.",
  artPlanningBoard:
    "Link planned work, milestones, and risks to the board to capture the shared planning context.",
  safeRole:
    "Choose the responsibility and record the assignee, then trace the role to the organization or artifact it serves.",
  continuousDeliveryPipeline:
    "Link the pipeline to its delivery organizations and add stages for exploration, integration, deployment, and release.",
  deliveryPipelineStage:
    "Choose the capability this stage represents and use Next stage to show its place in the pipeline.",
  architecturalRunway:
    "Describe the technical foundations available today and trace the upcoming work they enable.",
  objective:
    "State a qualitative result and link it to the measurable key results that show progress.",
  keyResult: "Specify a baseline, a target, and a unit to make achievement observable.",
  metric:
    "Record the unit, data source, and collection cadence so the measurement can be reproduced.",
  portfolioOutcome:
    "State the change sought at portfolio scope and trace it to investment decisions, key results, and ART outcomes.",
  artOutcome:
    "Link the outcome to its portfolio direction and refine it into results that can be pursued during a PI.",
  piOutcome:
    "Describe a measurable result for the upcoming Planning Interval and show which team outcomes advance it.",
  teamOutcome:
    "Describe a team’s contribution for the Planning Interval and link it to the outcomes it advances.",
  investmentStrategy:
    "Record which outcomes receive capacity or funding and the horizon over which the choices will be reviewed.",
  productVision: "Capture the desired customer future to guide the ART outcomes and roadmap.",
  outcomeRoadmap:
    "Connect desired outcomes and milestones to an evolving time horizon and review date.",
  realizedValue:
    "Record the actual impact, its units and observation period, and connect it to the output that produced it.",
  roi: "Record comparable investment and return figures for a stated period and currency.",
  aiNativeArt:
    "Organize teams around a product and trace the train’s outcomes, governance, and use of an innovation pipeline.",
  aiNativeTeam:
    "Show the people and capabilities involved in continuous delivery and in aligning, sensing, and responding.",
  teamCapability:
    "Name the Product, Builder, Domain Expert, or AI contribution and describe what it is responsible for.",
  aiValueArchitect:
    "Connect this role to the train or teams it supports and capture its focus for AI adoption.",
  piOutcomePlanning:
    "Use this event to link a Planning Interval’s intended results to key milestones and decisions.",
  piOutcomePlanningBoard:
    "Record the board’s planning focus and decisions, then link the outcomes, milestones, and risks visible on it.",
  senseAndRespond:
    "Link each event to the outcomes and evidence the ART reviews to decide what to adapt.",
  customerDemo:
    "Link the item shown to customers and the feedback or evidence generated by the session.",
  hypothesis:
    "Record an assumption and the evidence or threshold that would support it. Link the experiments that test it.",
  experiment:
    "Describe the test method and timebox, then link any hypothesis, prototype, or evidence.",
  aiPrototype:
    "Record what will be tested and the required fidelity, then link the hypothesis or evidence.",
  evidence:
    "Record the observable finding and its origin, date, and version so others can check the basis for a decision.",
  insight: "Preserve the interpretation and trace it to the evidence and the decision it informs.",
  intent:
    "Record the reason and boundaries of the intended result so people and agents can use it when making choices.",
  specification:
    "Describe the expected behavior and its operating boundaries in a form that can be revised and validated.",
  context:
    "Record domain facts and assumptions, and link them to specifications that depend on them.",
  curatedData:
    "Describe where the data came from, its freshness, and its classification so its use can be evaluated.",
  aiInnovationPipeline:
    "Link its stages and supporting workflows to the organizations that use them for delivery and feedback.",
  aiPipelineStage:
    "Choose a stage and connect it to the workflow or subsequent stage used in that context.",
  aiWorkflow:
    "Record the workflow version, owner and approval or oversight points, and link the resources and outputs it uses or produces.",
  sharedPlatform: "Describe the supported services and the workflows that run through them.",
  aiAgent:
    "State the agent’s bounded purpose, autonomy and oversight, and trace the model and governed information it uses.",
  aiModel:
    "Identify the provider, family and version, and record whether use of that model is approved in this context.",
  aiGovernance:
    "Connect this scope to its policies and risks so review responsibilities and controls can be traced.",
  embeddedPolicy: "State when the rule applies, what it requires, and the action for a violation.",
  aiRisk:
    "Record the risk and connect the affected activities, outcomes, or resources to the controls that address it.",
  humanReview:
    "Record reviewer, criteria, and result, then link the item inspected and any evidence retained.",
  aiEvaluation:
    "State what the evaluation checks and link the result to the item it validates and the data it uses.",
};

const safeEdges: Record<string, EdgeMeaning> = {
  organizes: {
    phrase: "organizes",
    detail:
      "Start at the organization or value stream and end at the delivery structure that belongs within that scope.",
  },
  supports: {
    phrase: "supports",
    detail:
      "Start at the contributor and end at the operation, customer, organization, or event it enables or assists.",
  },
  delivers: {
    phrase: "delivers",
    detail: "Start at the value stream, train, or team and end at what it delivers.",
  },
  defines: {
    phrase: "defines",
    detail:
      "Start at the owning portfolio, strategy, product, solution, or roadmap and end at the artifact it establishes.",
  },
  funds: {
    phrase: "provides funding for",
    detail:
      "Start at the portfolio or budget providing funding and end at the budget or value stream receiving it.",
  },
  governs: {
    phrase: "governs",
    detail:
      "Start at the governance authority or controlling rule and end at the budget, work, policy, or technology in its scope.",
  },
  managesBacklog: {
    phrase: "manages the backlog",
    detail: "Start at the owning organization and end at the backlog it manages.",
  },
  tracks: {
    phrase: "tracks",
    detail: "Start at the backlog and end at the work item recorded in it.",
  },
  decomposesInto: {
    phrase: "breaks down into",
    detail: "Start at the broader work item and end at one component of its delivery scope.",
  },
  enables: {
    phrase: "enables",
    detail:
      "Start at the enabling work or technical foundation and end at the value delivery or capability it supports.",
  },
  constrains: {
    phrase: "constrains",
    detail:
      "Start at the nonfunctional requirement and end at the work, product, or solution subject to it.",
  },
  alignsTo: {
    phrase: "aligns to",
    detail:
      "Start at the item or objective and end at the strategic theme or upstream objective that guides it.",
  },
  schedules: {
    phrase: "schedules",
    detail:
      "Start at the planning context and end at the timebox, milestone, or event it places on the schedule.",
  },
  plans: {
    phrase: "plans",
    detail:
      "Start at the plan, planning context, or board and end at the work, objective, or artifact it plans.",
  },
  contributesTo: {
    phrase: "contributes to",
    detail:
      "Start at the work, delivered output, or downstream outcome and end at the objective or outcome it advances.",
  },
  dependsOn: {
    phrase: "depends on",
    detail:
      "Start at the item that is blocked and end at the prerequisite. Reversing the link reverses which item must come first.",
  },
  coordinatesWith: {
    phrase: "coordinates with",
    detail:
      "Use this for collaboration between teams or trains. The link conveys coordination without prerequisite semantics.",
  },
  threatens: {
    phrase: "may put at risk",
    detail:
      "Start at the risk and end at the planning item, work, outcome, or resource whose success it may affect.",
  },
  takesRoleOn: {
    phrase: "takes a role within",
    detail: "Start at the role and end at the part of the organization it serves.",
  },
  owns: {
    phrase: "is accountable for",
    detail:
      "Start at the responsible role and end at the artifact or resource under its accountability.",
  },
  usesPipeline: {
    phrase: "uses the pipeline",
    detail: "Start at the delivery organization and end at the pipeline it uses.",
  },
  containsStage: {
    phrase: "contains the stage",
    detail: "Start at the pipeline and end at a stage that belongs to it.",
  },
  nextStage: {
    phrase: "is followed by",
    detail: "Start at the earlier stage and end at its successor in the progression.",
  },
  measuredBy: {
    phrase: "is measured by",
    detail:
      "Start at the item whose progress or value is being assessed and end at the key result or metric used for assessment.",
  },
  setsOutcome: {
    phrase: "sets the outcome",
    detail:
      "Start at the organization or timebox that establishes the intended result and end at that outcome.",
  },
  refinesOutcome: {
    phrase: "is refined into",
    detail:
      "Start at the broader outcome and end at an outcome at the next level. The refinement tree records one parent per child.",
  },
  prioritizes: {
    phrase: "prioritizes",
    detail:
      "Start at the investment or outcome that drives prioritization and end at what receives capacity or attention.",
  },
  realizes: {
    phrase: "results in",
    detail:
      "Start at a delivered output or measured value and end at the observed value or return it produces.",
  },
  informs: {
    phrase: "informs",
    detail:
      "Start at the evidence, insight, or measurement and end at the hypothesis, outcome, or strategy it helps revise.",
  },
  reviews: {
    phrase: "reviews",
    detail:
      "Start at the feedback event and end at the outcomes, outputs, or evidence it examines.",
  },
  organizedAround: {
    phrase: "is organized around",
    detail:
      "Start at the delivery structure, plan, or campaign and end at the product, outcome, milestone, capability, customer, or audience that shapes it.",
  },
  frames: {
    phrase: "frames",
    detail:
      "Start at the intent, specification, or context and end at the work or decision it gives boundaries to.",
  },
  testsHypothesis: {
    phrase: "tests the hypothesis",
    detail: "Start at the experiment or prototype and end at the testable assumption.",
  },
  produces: {
    phrase: "produces",
    detail: "Start at the workflow or activity and end at the output or evidence it generates.",
  },
  runsWorkflow: {
    phrase: "runs the workflow",
    detail: "Start at the stage or shared platform and end at the workflow carried out within it.",
  },
  uses: {
    phrase: "uses",
    detail:
      "Start at the workflow, agent, evaluation, or customer and end at the resource or offering it uses, such as a model, dataset, policy input, product, or solution.",
  },
  validates: {
    phrase: "checks",
    detail:
      "Start at the evaluation or review and end at the item whose evidence or conformity it checks.",
  },
  mitigates: {
    phrase: "mitigates",
    detail:
      "Start at the rule or assurance activity and end at the risk whose likelihood or impact it helps reduce.",
  },
};

type Topic = readonly [slug: string, title: string];
const safeTopics: Record<string, Topic> = {
  enterprise: ["enterprise/", "Enterprise"],
  portfolio: ["portfolio/", "Portfolio"],
  portfolioStrategy: ["portfolio-strategy/", "Portfolio Strategy"],
  portfolioVision: ["portfolio-vision/", "Portfolio Vision"],
  strategicTheme: ["strategic-themes", "Strategic Themes"],
  leanBudget: ["lean-budgets/", "Lean Budgets"],
  budgetGuardrail: ["guardrails/", "Guardrails"],
  developmentValueStream: ["development-value-streams", "Development Value Streams"],
  operationalValueStream: ["operational-value-streams/", "Operational Value Streams"],
  customer: ["customer-centricity/", "Customer Centricity"],
  product: ["solution/", "Products and Solutions"],
  solution: ["solution/", "Products and Solutions"],
  roadmap: ["roadmap/", "Roadmap"],
  milestone: ["roadmap/", "Roadmap"],
  solutionTrain: ["solution-train/", "Solution Train"],
  art: ["agile-release-train/", "Agile Release Train"],
  agileTeam: ["agile-teams/", "Agile Teams"],
  portfolioBacklog: ["portfolio-backlog/", "Portfolio Backlog"],
  solutionTrainBacklog: ["art-and-solution-train-backlogs/", "ART and Solution Train Backlogs"],
  artBacklog: ["art-and-solution-train-backlogs/", "ART and Solution Train Backlogs"],
  teamBacklog: ["team-backlog/", "Team Backlog"],
  epic: ["epic/", "Epic"],
  capability: ["features-and-capabilities/", "Features and Capabilities"],
  feature: ["features-and-capabilities/", "Features and Capabilities"],
  story: ["story/", "Story"],
  enabler: ["enablers/", "Enablers"],
  nfr: ["nonfunctional-requirements/", "Nonfunctional Requirements"],
  pi: ["planning-interval/", "Planning Interval"],
  iteration: ["iterations/", "Iterations"],
  piObjective: ["pi-objectives/", "PI Objectives"],
  risk: ["pi-planning/", "PI Planning and ROAM"],
  safeEvent: ["pi-planning/", "PI Planning"],
  artPlanningBoard: ["pi-planning/", "PI Planning"],
  continuousDeliveryPipeline: ["continuous-delivery-pipeline/", "Continuous Delivery Pipeline"],
  deliveryPipelineStage: ["continuous-delivery-pipeline/", "Continuous Delivery Pipeline"],
  architecturalRunway: ["architectural-runway/", "Architectural Runway"],
  objective: ["okrs/", "Objectives and Key Results"],
  keyResult: ["okrs/", "Objectives and Key Results"],
  metric: ["measure-and-grow/", "Measure and Grow"],
  portfolioOutcome: [
    "ain-safe-portfolio-outcomes-and-investment-strategy",
    "Portfolio Outcomes and Investment Strategy",
  ],
  artOutcome: ["ain-safe-art-outcomes", "ART Outcomes"],
  piOutcome: ["ain-safe-art-outcomes", "ART, PI, and Team Outcomes"],
  teamOutcome: ["ain-safe-art-outcomes", "ART, PI, and Team Outcomes"],
  investmentStrategy: [
    "ain-safe-portfolio-outcomes-and-investment-strategy",
    "Portfolio Outcomes and Investment Strategy",
  ],
  productVision: ["ain-safe-product-vision-and-roadmap", "Product Vision and Roadmap"],
  outcomeRoadmap: ["ain-safe-product-vision-and-roadmap", "Product Vision and Roadmap"],
  realizedValue: ["business-value", "Customer and Business Value"],
  roi: ["ain-safe-return-on-investment", "Return on Investment"],
  aiNativeArt: ["ain-safe-ai-native-art/", "AI-Native ART"],
  aiNativeTeam: ["ain-safe-ai-native-teams", "AI-Native Teams"],
  teamCapability: ["ain-safe-ai-native-teams", "AI-Native Teams"],
  aiValueArchitect: ["ain-safe-ai-value-architect", "AI Value Architect"],
  piOutcomePlanning: ["ain-safe-pi-outcome-planning", "PI Outcome Planning"],
  piOutcomePlanningBoard: ["ain-safe-pi-outcome-planning", "PI Outcome Planning"],
  senseAndRespond: ["ain-safe-sense-and-respond", "Sense and Respond"],
  customerDemo: ["ain-safe-sense-and-respond", "Sense and Respond"],
  intent: ["ain-safe-intent-specifications-context", "Intent, Specifications, and Context"],
  specification: ["ain-safe-intent-specifications-context", "Intent, Specifications, and Context"],
  context: ["ain-safe-intent-specifications-context", "Intent, Specifications, and Context"],
  curatedData: ["ain-safe-curated-data", "Curated Data"],
  aiGovernance: ["ain-safe-ai-governance-and-ethics", "AI Governance and Ethics"],
  aiRisk: ["ain-safe-ai-governance-and-ethics", "AI Governance and Ethics"],
  embeddedPolicy: ["ain-safe-ai-governance-and-ethics", "AI Governance and Ethics"],
};

const pipelineTopic: Topic = ["ain-safe-ai-innovation-pipeline", "AI Innovation Pipeline"];
for (const id of [
  "hypothesis",
  "experiment",
  "aiPrototype",
  "evidence",
  "insight",
  "aiInnovationPipeline",
  "aiPipelineStage",
  "aiWorkflow",
  "sharedPlatform",
  "aiAgent",
  "aiModel",
  "humanReview",
  "aiEvaluation",
]) {
  safeTopics[id] = pipelineTopic;
}

const safeEdgeTopics: Record<string, string> = {
  organizes: "developmentValueStream",
  supports: "operationalValueStream",
  delivers: "solution",
  defines: "portfolioStrategy",
  funds: "leanBudget",
  governs: "budgetGuardrail",
  managesBacklog: "artBacklog",
  tracks: "teamBacklog",
  decomposesInto: "feature",
  enables: "enabler",
  constrains: "nfr",
  alignsTo: "strategicTheme",
  schedules: "pi",
  plans: "artPlanningBoard",
  contributesTo: "piObjective",
  dependsOn: "artPlanningBoard",
  coordinatesWith: "art",
  threatens: "risk",
  usesPipeline: "continuousDeliveryPipeline",
  containsStage: "continuousDeliveryPipeline",
  nextStage: "continuousDeliveryPipeline",
  measuredBy: "objective",
  setsOutcome: "artOutcome",
  refinesOutcome: "artOutcome",
  prioritizes: "investmentStrategy",
  realizes: "realizedValue",
  informs: "outcomeRoadmap",
  reviews: "senseAndRespond",
  organizedAround: "aiNativeArt",
  frames: "intent",
  testsHypothesis: "hypothesis",
  produces: "aiInnovationPipeline",
  runsWorkflow: "aiWorkflow",
  uses: "aiWorkflow",
  validates: "aiEvaluation",
  mitigates: "aiGovernance",
};

const safeAiEdgeTopics: Record<string, string> = {
  governs: "aiGovernance",
  contributesTo: "artOutcome",
  usesPipeline: "aiInnovationPipeline",
  containsStage: "aiInnovationPipeline",
  nextStage: "aiInnovationPipeline",
  measuredBy: "artOutcome",
};

const archimateProperties: Record<string, string> = {
  sourceMultiplicity:
    "How many instances at the source end can be related to each target instance. Enter a cardinality such as 1, 0..1, or 0..*. The editor stores the notation as text.",
  targetMultiplicity:
    "How many instances at the target end can be related to each source instance. Enter a cardinality such as 1, 0..1, or 0..*. The editor stores the notation as text.",
  accessMode:
    "Select how the source uses the target. Access leaves the mode unspecified. Read brings information to the source, Write sends information to the target, and Read/write does both.",
  directed:
    "Give the association an explicit source and target. True shows a half-arrow at the target. False leaves the association undirected.",
  influenceStrength:
    "Describe the direction or strength of the effect on the target, such as +, −, or strong. The editor stores your notation as text.",
};

const universalProperties: Record<string, string> = {
  viewId:
    "Choose the saved view this object opens. All model opens the complete projection. The destination belongs to the same model.",
  text: "The body of a shared note. Edits appear on every occurrence of this Annotation.",
  verb: "A phrase that reads from source to target, such as “documents”. It becomes the edge caption. Use nonblank text of at most 256 characters on one line.",
};

const safeProperties: Record<string, string> = {
  mission: "Describe the enduring purpose of the organization, train, or team.",
  purpose: "Record why this item exists and the value, responsibility, or activity it supports.",
  planningHorizon:
    "The span over which the portfolio makes and reviews its plans or investment decisions.",
  strategicIntent:
    "State the strategic direction and the business change it is intended to achieve.",
  horizon: "The span of time covered by the strategy, vision, investment, or forecast.",
  futureState:
    "Describe the future portfolio landscape or operating conditions the portfolio aims to reach.",
  amount: "The funding allocated for the budget’s stated currency and time period.",
  currency:
    "The currency used for financial amounts. Use a code such as USD or EUR for consistent comparison.",
  period: "The budget, investment, or observation interval covered by the recorded value.",
  capacityAllocation:
    "Describe how available capacity or funds are apportioned across work categories.",
  policy: "State the rule that constrains or guides funding and spending decisions.",
  reviewCadence: "How often a policy, risk, or governance arrangement is reviewed.",
  trigger: "The event, request, or condition that starts the value stream.",
  value: "Describe the useful result that the development value stream delivers.",
  leadTime:
    "The elapsed time from a value stream’s trigger to delivery. Include a unit or time range.",
  customerResult: "The outcome the customer receives at the end of the operational value stream.",
  segment: "The customer group with shared needs, circumstances, or buying behavior.",
  need: "The problem or need the customer or story persona wants addressed.",
  customerProblem: "Describe the unmet customer need the product is intended to solve.",
  valueProposition: "Describe the benefit customers receive from using the product.",
  lifecycle:
    "Record the solution’s current stage or how it is managed through operation and retirement.",
  reviewDate:
    "The date on which the strategy or roadmap is to be reviewed. Use a date such as 2026-11-25.",
  targetDate: "The planned date for meeting or deciding this milestone.",
  exitCriteria: "Conditions used to decide whether the milestone has been reached.",
  status: "Record the current state of this item in its delivery, planning, or learning lifecycle.",
  cadence: "The recurring interval for delivery, coordination, or measurement.",
  capacity:
    "The amount of work the team, train, or timebox can take on. Use a consistent unit within the plan.",
  workingMethod: "The way this team plans and manages the flow of its work.",
  wipLimit: "The maximum number of items intended to be in progress in the same scope.",
  workKind:
    "Distinguish customer- or business-facing work from Enabler work that supports future delivery.",
  benefitHypothesis:
    "State the benefit expected from the work so that it can be tested against observed results.",
  leadingIndicators:
    "Record early measurements that would indicate whether the expected benefit is materializing.",
  mvp: "Describe the smallest deliverable or experiment that can test the epic’s benefit hypothesis.",
  forecastCost: "An estimate of the total investment required to implement the epic.",
  acceptanceCriteria:
    "State observable conditions that a reviewer can use to accept the behavior or output.",
  costOfDelay:
    "The relative cost or impact of postponing delivery. It is an input to Weighted Shortest Job First.",
  jobDuration:
    "The relative size or delivery time for this work. Use the same estimating scale across items you compare.",
  persona: "The role or user archetype from whose perspective the story describes a need.",
  benefit: "The useful result the story’s persona expects from satisfying the need.",
  points: "A relative estimate of story size on this team’s scale.",
  scope:
    "Define the delivery level, boundaries, or area of responsibility represented by this item.",
  kind: "Select the category that identifies the role, event, stage, enabler, or capability represented by this item.",
  attribute:
    "The quality being constrained, such as latency, availability, accessibility, or reliability.",
  threshold:
    "The measurable boundary a solution or evaluation must meet. Include units where relevant.",
  verification:
    "Describe how you will check and collect evidence that the quality threshold is met.",
  startDate: "The planned beginning of the timebox.",
  endDate: "The planned end of the timebox.",
  commitment: "Identify whether the objective is included in the team’s or ART’s PI commitment.",
  goal: "State the business or technical result intended for this Planning Interval.",
  plannedBusinessValue: "The business value assigned to this objective during planning.",
  actualBusinessValue: "The business value assessed after reviewing what the objective achieved.",
  impact: "How serious the consequences would be if this risk occurred.",
  likelihood: "How probable it is that the risk will occur.",
  response: "Describe the action, owner, or decision used to address the risk.",
  disposition:
    "Record the ROAM decision. Resolved closes the risk, Owned assigns someone to address it, Accepted acknowledges it, and Mitigated records action to reduce it.",
  date: "The date the event, review, or demonstration occurs.",
  summary: "Record the event’s key discussion, decision, or result.",
  focus: "The planning concern or area of responsibility this item focuses on.",
  confidence:
    "The confidence expressed in the plan. Use the same rating scale across comparable boards.",
  assignee: "The person or group expected to carry out this role.",
  responsibilities: "Describe the decisions, work, or support this role is accountable for.",
  readiness:
    "Describe what technical foundations are available now and what still needs preparation.",
  timeframe: "The period by which the objective or outcome is expected and reviewed.",
  intent: "Describe the result sought and why it is valuable.",
  baseline: "The starting measurement against which later progress is assessed.",
  target: "The measurement expected when the key result or objective is achieved.",
  actual: "The most recent observed measurement for this key result or metric.",
  unit: "The unit or scale shared by baseline, target, and observed values, such as hours, USD, or percent.",
  source: "Identify the system, dataset, or evidence reference from which the observation comes.",
  notes:
    "Record scheduling assumptions, timing considerations, or agreements that explain this link.",
  rationale:
    "Explain the reason for the recorded intent or dependency so the decision can be reviewed later.",
  category: "Identify the business outcome area this result primarily advances.",
  ambition:
    "Describe the stretch of this outcome. A Moonshot aims for an exceptional result. A Roofshot aims for a more attainable but still challenging result.",
  allocation: "Record how funding, capacity, or time is assigned to the selected outcomes.",
  desiredFuture: "Describe the future customer experience or situation envisioned for the product.",
  investment: "The cost of the resources committed during the period being assessed.",
  realizedReturn:
    "The return actually observed during the stated period, on a basis comparable to the investment.",
  activities:
    "Record how the team aligns on intent, senses new evidence, and responds by adapting its work.",
  responsibility:
    "Describe what this team capability contributes and which decisions or work it is responsible for.",
  decisions:
    "Record the choices made during planning and the conditions under which they should be revisited.",
  assumption: "State the proposition that the experiment or prototype will test.",
  successCriterion:
    "Name the observation or threshold that would count as support for the hypothesis.",
  method: "Describe how the experiment or evaluation collects and assesses evidence.",
  timebox: "The allowed duration or end date for the experiment.",
  finding: "Record the observation or conclusion that resulted from the work.",
  fidelity:
    "Describe how closely the prototype needs to resemble the intended solution to support the test.",
  version:
    "Identify the revision of this artifact, dataset, model, or workflow so decisions can be reproduced.",
  testGoal: "Describe the question this prototype is intended to help answer.",
  observationDate: "The date on which the evidence was observed, measured, or collected.",
  recommendation: "Record the decision or proposed action that follows from the insight.",
  constraints:
    "Describe design, regulatory, operational, or other boundaries within which the specification must be met.",
  domainFacts:
    "Record established facts about the people, systems, or operating environment relevant to the specification.",
  assumptions: "Record uncertain conditions that the team or agent is treating as true for now.",
  provenance: "Record where the data originated and how it was sourced, transformed, or curated.",
  classification: "Record the data’s sensitivity, access category, or handling classification.",
  freshness: "Record when the data was updated or how frequently it must be refreshed.",
  owner:
    "The person or group responsible for operating and maintaining this pipeline, workflow, or platform.",
  oversight:
    "Describe the human checks, approval points, and escalation paths that apply to the workflow or agent.",
  serviceScope: "The services the platform provides and the workflows or users they support.",
  autonomy:
    "Describe whether the agent assists a person, requires approval to act, or can act within defined bounds.",
  provider: "The organization or service that supplies the model.",
  family: "The product or model family that identifies related releases of the AI model.",
  approved: "Record whether this model version is approved for use in the modeled context.",
  pillar:
    "The area of AI governance the policy addresses, such as spend, responsible AI, agentic behavior, or risk.",
  rule: "State the condition and required behavior of the embedded policy.",
  action:
    "Record what happens when the policy’s conditions are violated, such as blocking, requesting approval, or escalating.",
  criteria: "The standards or rubric used to assess the item under review.",
  result: "Record the outcome of the review or evaluation using the available states.",
  reviewer: "The human reviewer or accountable group that carried out the check.",
};

const standardLabels: Record<string, string> = {
  archimate4: "ArchiMate 4",
  safe: "SAFe",
  "safe-core": "SAFe Core",
  "safe-ai": "SAFe AI-Native",
  universal: "Universal",
  structree: "Structree",
  mindmap: "Mind map",
  dependencies: "Task dependencies",
};

function lookup<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function systemOf(type: HelpType): string {
  if (type.systemId) return type.systemId;
  // Raw pack declarations otherwise lack the origin metadata assigned by composition.
  return "universalKind" in type && type.universalKind ? "universal" : "";
}

function localId(type: HelpType): string {
  return type.localTypeId ?? type.id;
}

function badgeFor(type?: HelpType): string | undefined {
  if (!type) return undefined;
  const system = systemOf(type);
  return type.systemLabel ?? lookup(standardLabels, system) ?? (system || undefined);
}

function builtInEdgeMeaning(type: EdgeType): EdgeMeaning | undefined {
  const system = systemOf(type);
  const id = localId(type);
  if (system === "archimate4") return lookup(archimateEdges, id);
  if (isSafe(system)) return lookup(safeEdges, id);
  const catalog = lookup(localEdges, system);
  return catalog ? lookup(catalog, type.universalKind ?? id) : undefined;
}

function platformGuide(section: string): DocumentationLink {
  return { label: "Platform modeling guide", url: `/assets/modeling-guide.html#${section}` };
}

function isSafe(system: string): boolean {
  return system === "safe" || system === "safe-core" || system === "safe-ai";
}

function documentationLinks(
  supplied: DocumentationLink[] | undefined,
  references: DocumentationLink[],
): DocumentationLink[] {
  const links = [...(supplied ?? []).filter((link) => isDocumentationUrl(link.url)), ...references];
  return [...new Map(links.map((link) => [link.url, { ...link }])).values()];
}

function safeReferences(type: HelpType, kind: Kind): DocumentationLink[] {
  const id = localId(type);
  const nodeId =
    kind === "node"
      ? id
      : ((["safe", "safe-ai"].includes(systemOf(type))
          ? lookup(safeAiEdgeTopics, id)
          : undefined) ?? lookup(safeEdgeTopics, id));
  const topic = nodeId && lookup(safeTopics, nodeId);
  return topic
    ? [
        {
          label: `Scaled Agile · ${topic[1]}`,
          url: `https://framework.scaledagile.com/${topic[0]}`,
        },
        safeKnowledge,
      ]
    : [safeKnowledge];
}

function standardReferences(type: HelpType, kind: Kind): DocumentationLink[] {
  const system = systemOf(type);
  if (system === "archimate4") return [archimateSpec];
  if (isSafe(system)) return safeReferences(type, kind);
  if (Object.hasOwn(localNodes, system)) return [platformGuide(system)];
  return [];
}

export function typeHelp(type: HelpType, kind: Kind): HelpContent {
  const system = systemOf(type);
  const id = localId(type);
  const detail: string[] = [];
  let definition: string | undefined;
  if (isDotLocalSourceType(type)) {
    detail.push(
      kind === "node"
        ? "The complete schema and Markdown body live in one source file. Use Edit source to change nested fields; all views refer to this same record, and named ports identify its declared relation fields."
        : "This relationship comes from a declared field in the source record. Creating it edits that field after schema and workflow validation. Removing a view occurrence leaves the source reference intact.",
    );
  } else if (kind === "edge" && "sources" in type) {
    const meaning = builtInEdgeMeaning(type);
    definition = meaning?.summary;
    if (meaning) detail.push(meaning.detail);
  } else if (system === "archimate4") {
    const entry = lookup(archimateNodes, id);
    if (entry) {
      definition = entry[0];
      detail.push(entry[1]);
    }
  } else if (isSafe(system)) {
    const example = lookup(safeNodes, id);
    if (example) detail.push(example);
    else
      detail.push(
        kind === "node"
          ? "Reuse this model object in the applicable SAFe discipline and competency views. Its identity and properties are shared; each view keeps its own placement."
          : "Create this relationship in the stated source-to-target direction. The editor validates the endpoint types and any named-port restrictions before saving.",
      );
  } else {
    const catalog = lookup(localNodes, system);
    const entry = catalog && lookup(catalog, id);
    if (entry) {
      definition = entry[0];
      detail.push(entry[1]);
    }
  }
  if (!detail.length && isSafe(system))
    detail.push(
      kind === "node"
        ? "Reuse this object in any applicable discipline, competency or general view. Its model properties are shared while placement remains specific to each view."
        : "Read this relationship from its source to its target. The listed endpoint rules are this editor’s modeling policy; they are validated for both UI and AI commands.",
    );
  if (!detail.length && system === "bpmn")
    detail.push(
      kind === "node"
        ? "Set the process, participant, lane or attached activity references where applicable. The editor uses them to validate flow scope; visual overlap alone does not establish containment."
        : "Read the connector from its source to its target. Sequence Flow stays within a process scope, while Message Flow crosses participants. The editor checks endpoint kinds and any declared scope references.",
    );
  if (!detail.length && system === "wbs")
    detail.push(
      kind === "node"
        ? "Place this scope element in a decomposition tree. Work packages are leaves; each other element may be broken down into smaller work, with one parent per child and no cycles."
        : "Connect the encompassing scope to the work it contains. Each child has at most one decomposition parent, cycles are rejected, and work packages cannot contain children. Universal relations remain available for other meanings.",
    );
  if (!detail.length && system === "dfd")
    detail.push(
      kind === "node"
        ? "Reuse this object in context, overview and detailed views. Placement belongs to each view. Context hides data stores; finer process decomposition and cross-level balancing are authored manually. Use a view reference to navigate to a detailed diagram."
        : "The arrow follows the actual movement of information. A process must be at one or both endpoints. Reads point from a store to a process; writes point from a process to a store. Different payloads may use parallel flows. Data carried is the required visible caption; use universal relations for other meanings.",
    );
  return {
    title: type.label,
    summary:
      type.description?.trim() ||
      definition ||
      (kind === "node"
        ? `A model object of the ${type.label} type.`
        : `A ${type.label} link between model objects.`),
    details: detail,
    links: documentationLinks(type.documentation, standardReferences(type, kind)),
    badge: badgeFor(type),
  };
}

function propertyValue(type: EdgeType, key: string, properties: Properties) {
  return properties[key] ?? type.properties?.[key]?.default;
}

function contextualPhrase(
  type: EdgeType,
  properties: Properties,
): [phrase: string | undefined, detail?: string] {
  const system = systemOf(type);
  const id = localId(type);
  if (isDfdDataFlow(type)) {
    const data = propertyValue(type, "data", properties);
    return [
      typeof data === "string" && data.trim() ? `sends ${data.trim()} to` : "sends data to",
      "Direction describes where the information moves, not which activity executes next. Name the payload in Data carried.",
    ];
  }
  if (system === "archimate4" && id === "access") {
    switch (propertyValue(type, "accessMode", properties)) {
      case "read":
        return [
          "reads from",
          "Information moves from the accessed target to the source. The relationship still runs from the accessor to the object it reads.",
        ];
      case "write":
        return [
          "writes to",
          "Information moves from the accessing source to the target it updates.",
        ];
      case "readWrite":
        return [
          "reads from and writes to",
          "Information moves in both directions. The source is the accessor and the target is the accessed object.",
        ];
      default:
        return ["accesses", "The access mode is unspecified."];
    }
  }
  if (system === "archimate4" && id === "association") {
    return propertyValue(type, "directed", properties) === true
      ? [
          "has a directed association to",
          "This direction gives the source and target distinct roles. Reversing the relationship changes which endpoint is the source.",
        ]
      : [
          "is associated with",
          "The association is undirected and has the same meaning if the endpoints are reversed.",
        ];
  }
  if (system === "universal" && (type.universalKind ?? id) === "custom") {
    const verb = propertyValue(type, "verb", properties);
    if (typeof verb === "string" && verb.trim()) return [verb.trim()];
    return ["links to", "Enter the verb to state what the source does in relation to the target."];
  }
  return [builtInEdgeMeaning(type)?.phrase];
}

/** Describe the proposed relationship in its stored endpoint order. */
export function relationshipHelp(
  type: EdgeType,
  sourceLabel: string,
  targetLabel: string,
  properties: Properties = {},
): HelpContent {
  const help = typeHelp(type, "edge");
  const [phrase, qualification] = contextualPhrase(type, properties);
  return {
    ...help,
    summary: phrase
      ? `${sourceLabel} ${phrase} ${targetLabel}.`
      : `${sourceLabel} → ${targetLabel} · ${type.label}`,
    details: [...(qualification ? [qualification] : []), help.summary, ...help.details],
  };
}

function safePropertyMeaning(key: string, spec: PropertySpec, id: string): string | undefined {
  if (key === "value" && spec.type === "number")
    return "Record the observed amount of value, on the scale named in Unit.";
  if (key === "impact" && spec.type === "string")
    return "Describe the observed effect on the customer or business during the stated period.";
  if (key === "status" && id === "epic")
    return "Record where this epic sits in the Portfolio Kanban investment process.";
  if (key === "status" && id === "hypothesis")
    return "Record whether the available evidence supports, refutes, or leaves the assumption open.";
  if (
    key === "status" &&
    ["portfolioOutcome", "artOutcome", "piOutcome", "teamOutcome"].includes(id)
  ) {
    return "Record how the measurable outcome is progressing against its commitment or target.";
  }
  if (key === "kind") {
    switch (id) {
      case "safeRole":
        return "Choose the role whose responsibilities or accountability the node represents.";
      case "safeEvent":
        return "Choose the collaboration, planning, or feedback event represented by this node.";
      case "iteration":
        return "Identify whether the iteration is a regular delivery timebox or reserved for innovation and planning.";
      case "enabler":
        return "Identify the future work supported through exploration, architecture, infrastructure, or compliance.";
      case "teamCapability":
        return "Select the type of contribution this capability provides to the AI-Native Team.";
      case "aiPipelineStage":
        return "Select the lifecycle step from discovery through release that this stage represents.";
      case "deliveryPipelineStage":
        return "Select the continuous delivery capability represented by this stage.";
    }
  }
  return lookup(safeProperties, key);
}

function propertyMeaning(key: string, spec: PropertySpec, type?: HelpType): string | undefined {
  if (!type) return undefined;
  const system = systemOf(type);
  if (system === "archimate4") return lookup(archimateProperties, key);
  if (system === "universal") return lookup(universalProperties, key);
  if (isSafe(system)) return safePropertyMeaning(key, spec, localId(type));
  if (key === "details" && system === "structree")
    return "Record the knowledge, expected behavior, work description, or evidence represented by this item.";
  if (key === "status" && (system === "dependencies" || system === "structree"))
    return "Track whether the task is pending, in progress, or complete.";
  return undefined;
}

function propertyFormat(spec: PropertySpec): string {
  switch (spec.type) {
    case "string":
      return "Enter text.";
    case "number":
      return "Enter a number.";
    case "boolean":
      return "Choose true or false.";
    case "enum":
      return "Choose one of the allowed values.";
  }
}

export function propertyHelp(key: string, spec: PropertySpec, type?: HelpType): HelpContent {
  const meaning = spec.description?.trim() || propertyMeaning(key, spec, type);
  const details = [spec.required ? "A value is required." : "This field is optional."];
  if (meaning) details.push(propertyFormat(spec));
  if (spec.options?.length) details.push(`Allowed values are ${spec.options.join(", ")}.`);
  if (spec.default !== undefined) {
    const initial = spec.default === "" ? "empty text" : String(spec.default);
    details.push(`New objects default to ${initial} when no value is provided.`);
  }
  const references = type ? standardReferences(type, "sources" in type ? "edge" : "node") : [];
  if (type && ["costOfDelay", "jobDuration"].includes(key) && isSafe(systemOf(type))) {
    references.unshift({
      label: "Scaled Agile · Weighted Shortest Job First",
      url: "https://framework.scaledagile.com/wsjf/",
    });
  }
  return {
    title: spec.label,
    summary: meaning || propertyFormat(spec),
    details,
    links: documentationLinks(
      spec.documentation,
      documentationLinks(type?.documentation, references),
    ),
    badge: badgeFor(type),
  };
}

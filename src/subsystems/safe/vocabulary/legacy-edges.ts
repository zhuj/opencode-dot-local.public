import { categories } from "./categories.ts";
import { string } from "./legacy-properties.ts";
import type { SafeEdge } from "./types.ts";

type Pair = NonNullable<SafeEdge["connections"]>[number];
type PairedEdge = SafeEdge & { connections: Pair[] };

function pairs(sources: string | string[], targets: string | string[]): Pair[] {
  const from = typeof sources === "string" ? [sources] : sources;
  const to = typeof targets === "string" ? [targets] : targets;
  return from.flatMap((source) => to.map((target) => ({ source, target })));
}

function pairFields(connections: Pair[]): Pick<PairedEdge, "sources" | "targets" | "connections"> {
  return {
    sources: [...new Set(connections.map((pair) => pair.source))],
    targets: [...new Set(connections.map((pair) => pair.target))],
    connections,
  };
}

function edge(
  id: string,
  label: string,
  group: keyof typeof categories,
  connections: Pair[],
  description: string,
  properties?: SafeEdge["properties"],
): PairedEdge {
  return {
    id,
    label,
    category: categories[group],
    description,
    ...pairFields(connections),
    ...(properties && { properties }),
  };
}

const work = ["epic", "capability", "feature", "story", "enabler"];
const prerequisites = [...work, "milestone"];
const scheduleFields = { notes: string("Planning notes") };
const linkReason = { rationale: string("Rationale") };

export const coreEdges: PairedEdge[] = [
  edge(
    "organizes",
    "Organizes",
    "delivery",
    [
      ...pairs("enterprise", "portfolio"),
      ...pairs("portfolio", "developmentValueStream"),
      ...pairs("developmentValueStream", ["art", "solutionTrain"]),
      ...pairs("solutionTrain", "art"),
      ...pairs("art", "agileTeam"),
    ],
    "Connect an organization or value stream to its delivery structure.",
  ),
  edge(
    "supports",
    "Supports",
    "value",
    [
      ...pairs(["developmentValueStream", "solution"], "operationalValueStream"),
      ...pairs("operationalValueStream", "customer"),
    ],
    "Connect work and solutions to the operational flow of customer value.",
  ),
  edge(
    "delivers",
    "Delivers",
    "value",
    [
      ...pairs(["developmentValueStream", "solutionTrain"], "solution"),
      ...pairs("art", ["product", "solution"]),
      ...pairs("agileTeam", ["feature", "story", "enabler"]),
    ],
    "Connect a delivery organization to what it produces.",
  ),
  edge(
    "defines",
    "Defines",
    "portfolio",
    [
      ...pairs("portfolio", ["portfolioStrategy", "portfolioVision"]),
      ...pairs("portfolioStrategy", "strategicTheme"),
      ...pairs(["product", "solution"], "roadmap"),
      ...pairs("roadmap", "milestone"),
    ],
    "Associate strategy, vision or delivery forecasts with their owning concept.",
  ),
  edge(
    "funds",
    "Funds",
    "portfolio",
    [...pairs("portfolio", "leanBudget"), ...pairs("leanBudget", "developmentValueStream")],
    "Trace allocated funding to the value stream it supports.",
  ),
  edge(
    "governs",
    "Governs",
    "portfolio",
    pairs("budgetGuardrail", ["leanBudget", "developmentValueStream", "epic"]),
    "Apply a budget guardrail or an AI governance policy within its scope.",
  ),
  edge(
    "managesBacklog",
    "Manages backlog",
    "backlog",
    [
      ...pairs("portfolio", "portfolioBacklog"),
      ...pairs("solutionTrain", "solutionTrainBacklog"),
      ...pairs("art", "artBacklog"),
      ...pairs("agileTeam", "teamBacklog"),
    ],
    "Connect the owning organization to its backlog.",
  ),
  edge(
    "tracks",
    "Tracks",
    "backlog",
    [
      ...pairs("portfolioBacklog", ["epic", "enabler"]),
      ...pairs("solutionTrainBacklog", ["capability", "enabler"]),
      ...pairs("artBacklog", ["feature", "enabler"]),
      ...pairs("teamBacklog", ["story", "enabler"]),
    ],
    "Capture a work item in a backlog of the appropriate level.",
  ),
  edge(
    "decomposesInto",
    "Decomposes into",
    "backlog",
    [
      ...pairs("epic", ["capability", "feature"]),
      ...pairs("capability", "feature"),
      ...pairs("feature", "story"),
    ],
    "Connect broader work to a supported finer-grained work type.",
  ),
  edge(
    "enables",
    "Enables",
    "backlog",
    [
      ...pairs("enabler", [
        ...work,
        "product",
        "solution",
        "continuousDeliveryPipeline",
        "architecturalRunway",
      ]),
      ...pairs("architecturalRunway", ["capability", "feature"]),
    ],
    "Record the delivery that enabling work or existing architecture makes possible.",
  ),
  edge(
    "constrains",
    "Constrains",
    "backlog",
    pairs("nfr", ["capability", "feature", "story", "product", "solution"]),
    "Apply a nonfunctional requirement to an eligible item.",
  ),
  edge(
    "alignsTo",
    "Aligns to",
    "portfolio",
    [
      ...pairs(["epic", "objective", "piObjective"], "strategicTheme"),
      ...pairs("piObjective", "piObjective"),
    ],
    "Trace work and objectives to strategic direction or upstream objectives.",
  ),
  edge(
    "schedules",
    "Schedules",
    "planning",
    [
      ...pairs(["art", "solutionTrain"], "pi"),
      ...pairs("pi", "iteration"),
      ...pairs(["pi", "iteration"], ["milestone", "safeEvent"]),
    ],
    "Place a timebox, milestone or event in its scheduling context.",
    scheduleFields,
  ),
  edge(
    "plans",
    "Plans",
    "planning",
    [
      ...pairs("pi", ["capability", "feature", "enabler", "piObjective"]),
      ...pairs("iteration", ["story", "enabler"]),
      ...pairs(["art", "agileTeam"], "piObjective"),
      ...pairs("artPlanningBoard", ["feature", "milestone", "risk"]),
      ...pairs("safeEvent", "artPlanningBoard"),
    ],
    "Link work, objectives, planning boards and timeboxes.",
  ),
  edge(
    "contributesTo",
    "Contributes to",
    "measure",
    pairs(["capability", "feature", "story", "enabler"], "piObjective"),
    "Trace a piece of work to an objective or intended outcome.",
  ),
  edge(
    "dependsOn",
    "Depends on",
    "backlog",
    pairs(prerequisites, prerequisites),
    "Connect a planned item to its prerequisite.",
    linkReason,
  ),
  edge(
    "coordinatesWith",
    "Coordinates with",
    "delivery",
    [...pairs("agileTeam", "agileTeam"), ...pairs("art", "art")],
    "Describe coordination that can be reciprocal without implying a blocking dependency.",
  ),
  edge(
    "threatens",
    "Threatens",
    "planning",
    pairs("risk", ["pi", "piObjective", "milestone", ...work]),
    "Connect a risk to the work, outcome or planning artifact it may affect.",
  ),
  edge(
    "takesRoleOn",
    "Takes role on",
    "role",
    pairs("safeRole", [
      "enterprise",
      "portfolio",
      "developmentValueStream",
      "solutionTrain",
      "art",
      "agileTeam",
    ]),
    "Assign a role to the part of the organization it serves.",
  ),
  edge(
    "owns",
    "Owns",
    "role",
    pairs("safeRole", [
      "epic",
      "portfolioBacklog",
      "solutionTrainBacklog",
      "artBacklog",
      "teamBacklog",
      "risk",
      "nfr",
    ]),
    "Record accountability for an artifact.",
  ),
  edge(
    "usesPipeline",
    "Uses pipeline",
    "flow",
    pairs(["art", "solutionTrain"], "continuousDeliveryPipeline"),
    "Connect delivery organizations to pipelines they use.",
  ),
  edge(
    "containsStage",
    "Contains stage",
    "flow",
    pairs("continuousDeliveryPipeline", "deliveryPipelineStage"),
    "Show which stages belong to a pipeline.",
  ),
  edge(
    "nextStage",
    "Next stage",
    "flow",
    pairs("deliveryPipelineStage", "deliveryPipelineStage"),
    "Draw the forward progression between stages.",
  ),
  edge(
    "measuredBy",
    "Measured by",
    "measure",
    [...pairs(["objective", "strategicTheme"], "keyResult"), ...pairs("keyResult", "metric")],
    "Identify a key result or metric used to assess the source.",
  ),
];

const outcomes = ["portfolioOutcome", "artOutcome", "piOutcome", "teamOutcome"];
const productOutputs = ["product", "solution"];
const teamOutputs = ["feature", "enabler", "experiment", "aiPrototype"];
const outputs = [...productOutputs, ...teamOutputs];
const evidence = ["evidence", "insight"];
const grounding = ["intent", "specification", "context", "curatedData"];
const implementation = ["aiWorkflow", "aiAgent", "aiModel"];
const assurance = ["aiEvaluation", "humanReview"];
const extendedPrerequisites = [...prerequisites, "experiment", "aiPrototype"];

const aiAdditions: Record<string, Pair[]> = {
  organizes: [
    ...pairs(["developmentValueStream", "solutionTrain"], "aiNativeArt"),
    ...pairs("art", "aiNativeTeam"),
    ...pairs("aiNativeArt", ["agileTeam", "aiNativeTeam"]),
  ],
  supports: [
    ...pairs("aiValueArchitect", ["art", "aiNativeArt", "agileTeam", "aiNativeTeam"]),
    ...pairs("customer", "customerDemo"),
  ],
  delivers: [...pairs("aiNativeArt", productOutputs), ...pairs("aiNativeTeam", teamOutputs)],
  defines: [...pairs(productOutputs, "productVision"), ...pairs("portfolio", "investmentStrategy")],
  governs: [
    ...pairs("portfolio", "aiGovernance"),
    ...pairs("aiGovernance", ["embeddedPolicy", "aiRisk"]),
    ...pairs("embeddedPolicy", [
      ...implementation,
      "sharedPlatform",
      "curatedData",
      "aiEvaluation",
    ]),
  ],
  managesBacklog: [...pairs("aiNativeArt", "artBacklog"), ...pairs("aiNativeTeam", "teamBacklog")],
  tracks: pairs(["artBacklog", "teamBacklog"], ["experiment", "aiPrototype"]),
  enables: pairs("enabler", ["aiInnovationPipeline", "aiWorkflow", "sharedPlatform"]),
  schedules: [
    ...pairs("aiNativeArt", "pi"),
    ...pairs("pi", "piOutcomePlanning"),
    ...pairs("iteration", ["senseAndRespond", "customerDemo"]),
  ],
  plans: [
    ...pairs("pi", ["piOutcome", "teamOutcome"]),
    ...pairs("piOutcomePlanning", "piOutcomePlanningBoard"),
    ...pairs("piOutcomePlanningBoard", ["piOutcome", "teamOutcome", "milestone", "risk", "aiRisk"]),
  ],
  contributesTo: [
    ...pairs(productOutputs, ["portfolioOutcome", "artOutcome"]),
    ...pairs(teamOutputs, outcomes.slice(1)),
    ...pairs("artOutcome", "portfolioOutcome"),
    ...pairs("piOutcome", "artOutcome"),
    ...pairs("teamOutcome", ["piOutcome", "artOutcome"]),
  ],
  dependsOn: [
    ...pairs(prerequisites, ["experiment", "aiPrototype"]),
    ...pairs(["experiment", "aiPrototype"], extendedPrerequisites),
  ],
  coordinatesWith: [
    ...pairs("aiNativeTeam", ["aiNativeTeam", "agileTeam"]),
    ...pairs("agileTeam", "aiNativeTeam"),
    ...pairs("aiNativeArt", ["aiNativeArt", "art"]),
    ...pairs("art", "aiNativeArt"),
  ],
  threatens: pairs("aiRisk", [
    ...outcomes,
    ...outputs,
    ...implementation,
    "curatedData",
    "sharedPlatform",
  ]),
  takesRoleOn: [
    ...pairs("safeRole", ["aiNativeArt", "aiNativeTeam"]),
    ...pairs("aiValueArchitect", ["aiNativeArt", "aiNativeTeam"]),
  ],
  owns: [
    ...pairs(
      ["safeRole", "aiValueArchitect"],
      ["aiWorkflow", "embeddedPolicy", "aiRisk", "sharedPlatform", "curatedData"],
    ),
  ],
  usesPipeline: pairs(["art", "agileTeam", "aiNativeArt", "aiNativeTeam"], "aiInnovationPipeline"),
  containsStage: pairs("aiInnovationPipeline", "aiPipelineStage"),
  nextStage: pairs("aiPipelineStage", "aiPipelineStage"),
  measuredBy: [
    ...pairs(outcomes, ["keyResult", "metric"]),
    ...pairs([...outputs, "realizedValue", "roi"], "metric"),
  ],
};

export const aiEdges: SafeEdge[] = [
  edge(
    "setsOutcome",
    "Sets outcome",
    "outcome",
    [
      ...pairs("portfolio", "portfolioOutcome"),
      ...pairs(["art", "aiNativeArt"], ["artOutcome", "piOutcome"]),
      ...pairs("pi", ["piOutcome", "teamOutcome"]),
      ...pairs(["agileTeam", "aiNativeTeam"], "teamOutcome"),
    ],
    "Connect an outcome to its establishing organization or timebox.",
  ),
  edge(
    "refinesOutcome",
    "Refines outcome",
    "outcome",
    [
      ...pairs("portfolioOutcome", "artOutcome"),
      ...pairs("artOutcome", "piOutcome"),
      ...pairs("piOutcome", "teamOutcome"),
    ],
    "Link each outcome to its refinements at the next level of the outcome tree.",
  ),
  edge(
    "prioritizes",
    "Prioritizes",
    "outcome",
    [
      ...pairs("investmentStrategy", "portfolioOutcome"),
      ...pairs("portfolioOutcome", productOutputs),
      ...pairs(outcomes.slice(1), teamOutputs),
    ],
    "Trace portfolio investment and delivery capacity to a prioritized outcome or output.",
  ),
  edge(
    "realizes",
    "Realizes",
    "outcome",
    [...pairs(outputs, "realizedValue"), ...pairs("realizedValue", "roi")],
    "Link delivered outputs to observed value and return.",
  ),
  edge(
    "informs",
    "Informs",
    "discovery",
    pairs(
      [...evidence, "metric", "realizedValue", "roi"],
      [...outcomes, "investmentStrategy", "productVision", "outcomeRoadmap", "hypothesis"],
    ),
    "Feed observed results and insights into outcome and strategy decisions.",
  ),
  edge(
    "reviews",
    "Reviews",
    "aiPlanning",
    [
      ...pairs("senseAndRespond", ["piOutcome", "teamOutcome", ...outputs, ...evidence]),
      ...pairs("customerDemo", ["product", "solution", "feature", "aiPrototype"]),
    ],
    "Record the intent, work or evidence inspected in a feedback event.",
  ),
  edge(
    "organizedAround",
    "Organized around",
    "aiPlanning",
    [
      ...pairs("aiNativeArt", [...productOutputs, "productVision"]),
      ...pairs("aiNativeTeam", "teamCapability"),
      ...pairs("productVision", ["outcomeRoadmap", "artOutcome"]),
      ...pairs("outcomeRoadmap", [...outcomes, "milestone"]),
    ],
    "Relate AI-Native delivery to product vision, outcome roadmaps and team capabilities.",
  ),
  edge(
    "frames",
    "Frames",
    "grounding",
    [
      ...pairs("intent", [...outcomes, "hypothesis"]),
      ...pairs("specification", ["intent", ...outputs]),
      ...pairs("context", "specification"),
    ],
    "Link intent, specification and context to the decisions and work they inform.",
  ),
  edge(
    "testsHypothesis",
    "Tests hypothesis",
    "discovery",
    pairs(["experiment", "aiPrototype"], "hypothesis"),
    "Connect a learning output to the underlying assumption.",
  ),
  edge(
    "produces",
    "Produces",
    "discovery",
    [
      ...pairs("experiment", "aiPrototype"),
      ...pairs("aiWorkflow", [...outputs, ...evidence]),
      ...pairs([...assurance, "customerDemo", "experiment", "aiPrototype"], evidence),
    ],
    "Capture an output or evidence generated during AI-enabled work.",
  ),
  edge(
    "runsWorkflow",
    "Runs workflow",
    "pipeline",
    pairs(["aiPipelineStage", "sharedPlatform"], "aiWorkflow"),
    "Connect a pipeline stage or enabling platform to its workflow.",
  ),
  edge(
    "uses",
    "Uses",
    "pipeline",
    [
      ...pairs("aiWorkflow", ["aiAgent", "aiModel", "sharedPlatform", ...grounding, "evidence"]),
      ...pairs("aiAgent", ["aiModel", "curatedData", "specification"]),
      ...pairs("aiEvaluation", "curatedData"),
    ],
    "Identify the models, data, agents and grounding available to the source.",
  ),
  edge(
    "validates",
    "Validates",
    "governance",
    pairs(assurance, [...outputs, ...implementation, "specification", "embeddedPolicy"]),
    "Connect evaluation or human review to the item it checks.",
  ),
  edge(
    "mitigates",
    "Mitigates",
    "governance",
    pairs(["embeddedPolicy", ...assurance], ["aiRisk", "risk"]),
    "Record an assurance activity or rule that addresses a risk.",
  ),
];

export const sharedAiEdges = coreEdges.map((relation) => {
  const additions = aiAdditions[relation.id];
  return additions
    ? { ...relation, ...pairFields([...relation.connections, ...additions]) }
    : relation;
});

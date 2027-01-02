import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType, Properties } from "./contracts.js";

/** Original editor notation informed by official framework motifs; no poster SVG paths are reused. */
export interface SafeTypeIdentity {
  id?: string;
  systemId?: string;
  localTypeId?: string;
}
export const SAFE_FAMILIES = Object.freeze({
  scope: Object.freeze({ label: "Scope and organization", fill: "#E8EDF4", color: "#52657C" }),
  direction: Object.freeze({ label: "Strategy and outcomes", fill: "#FFF0CB", color: "#947016" }),
  work: Object.freeze({ label: "Work and backlogs", fill: "#E4EEFC", color: "#466DAB" }),
  systems: Object.freeze({ label: "Systems and flow", fill: "#DEF1EF", color: "#357C77" }),
  coordination: Object.freeze({
    label: "Coordination and governance",
    fill: "#F0E7F8",
    color: "#79529A",
  }),
  discovery: Object.freeze({ label: "Discovery and evidence", fill: "#FBE8DC", color: "#A15E37" }),
  assurance: Object.freeze({ label: "Quality and measures", fill: "#E5F0DF", color: "#557942" }),
});
export type SafeFamily = keyof typeof SAFE_FAMILIES;

/** Canonical IDs own style identity; translated labels and palette categories do not. */
export const SAFE_TYPES = Object.freeze({
  enterprise: { typeLabel: "Enterprise", family: "scope", shape: "group", glyph: "enterprise" },
  portfolio: { typeLabel: "Portfolio", family: "scope", shape: "group", glyph: "portfolio" },
  portfolioStrategy: {
    typeLabel: "Portfolio Strategy",
    family: "direction",
    shape: "document",
    glyph: "strategy",
  },
  portfolioVision: {
    typeLabel: "Portfolio Vision",
    family: "direction",
    shape: "document",
    glyph: "vision",
  },
  strategicTheme: {
    typeLabel: "Strategic Theme",
    family: "direction",
    shape: "diamond",
    glyph: "goal",
  },
  leanBudget: {
    typeLabel: "Lean Budget",
    family: "coordination",
    shape: "document",
    glyph: "budget",
  },
  budgetGuardrail: {
    typeLabel: "Budget Guardrail",
    family: "coordination",
    shape: "document",
    glyph: "guardrail",
  },
  developmentValueStream: {
    typeLabel: "Development Value Stream",
    family: "systems",
    shape: "group",
    glyph: "flow",
  },
  operationalValueStream: {
    typeLabel: "Operational Value Stream",
    family: "systems",
    shape: "parallelogram",
    glyph: "flow",
  },
  customer: { typeLabel: "Customer", family: "scope", shape: "ellipse", glyph: "customer" },
  product: { typeLabel: "Product", family: "systems", shape: "component", glyph: "product" },
  solution: { typeLabel: "Solution", family: "systems", shape: "component", glyph: "solution" },
  roadmap: { typeLabel: "Roadmap", family: "coordination", shape: "document", glyph: "roadmap" },
  milestone: {
    typeLabel: "Milestone",
    family: "coordination",
    shape: "diamond",
    glyph: "milestone",
  },
  solutionTrain: {
    typeLabel: "Solution Train",
    family: "scope",
    shape: "group",
    glyph: "solution-train",
  },
  art: { typeLabel: "Agile Release Train", family: "scope", shape: "group", glyph: "train" },
  agileTeam: { typeLabel: "Agile Team", family: "scope", shape: "rounded", glyph: "team" },
  portfolioBacklog: {
    typeLabel: "Portfolio Backlog",
    family: "work",
    shape: "document",
    glyph: "backlog",
  },
  solutionTrainBacklog: {
    typeLabel: "Solution Train Backlog",
    family: "work",
    shape: "document",
    glyph: "backlog",
  },
  artBacklog: { typeLabel: "ART Backlog", family: "work", shape: "document", glyph: "backlog" },
  teamBacklog: { typeLabel: "Team Backlog", family: "work", shape: "document", glyph: "backlog" },
  epic: { typeLabel: "Epic", family: "work", shape: "hexagon", glyph: "epic" },
  capability: { typeLabel: "Capability", family: "work", shape: "hexagon", glyph: "capability" },
  feature: { typeLabel: "Feature", family: "work", shape: "rect", glyph: "feature" },
  story: { typeLabel: "Story", family: "work", shape: "rounded", glyph: "story" },
  enabler: { typeLabel: "Enabler", family: "work", shape: "rect", glyph: "enabler" },
  nfr: {
    typeLabel: "Nonfunctional Requirement",
    family: "direction",
    shape: "document",
    glyph: "requirement",
  },
  pi: { typeLabel: "Planning Interval", family: "coordination", shape: "event", glyph: "calendar" },
  iteration: { typeLabel: "Iteration", family: "coordination", shape: "event", glyph: "iteration" },
  piObjective: {
    typeLabel: "PI Objective",
    family: "direction",
    shape: "diamond",
    glyph: "objectives",
  },
  risk: { typeLabel: "Risk", family: "coordination", shape: "diamond", glyph: "risk" },
  safeEvent: { typeLabel: "SAFe Event", family: "coordination", shape: "event", glyph: "calendar" },
  artPlanningBoard: {
    typeLabel: "ART Planning Board",
    family: "coordination",
    shape: "document",
    glyph: "board",
  },
  safeRole: { typeLabel: "SAFe Role", family: "scope", shape: "ellipse", glyph: "person" },
  continuousDeliveryPipeline: {
    typeLabel: "Continuous Delivery Pipeline",
    family: "systems",
    shape: "component",
    glyph: "continuous",
  },
  deliveryPipelineStage: {
    typeLabel: "Delivery Pipeline Stage",
    family: "systems",
    shape: "event",
    glyph: "stage",
  },
  architecturalRunway: {
    typeLabel: "Architectural Runway",
    family: "systems",
    shape: "component",
    glyph: "runway",
  },
  objective: { typeLabel: "Objective", family: "direction", shape: "diamond", glyph: "goal" },
  keyResult: { typeLabel: "Key Result", family: "assurance", shape: "rect", glyph: "measure" },
  metric: { typeLabel: "Metric", family: "assurance", shape: "parallelogram", glyph: "metric" },
  portfolioOutcome: {
    typeLabel: "Portfolio Outcome",
    family: "direction",
    shape: "diamond",
    glyph: "outcome",
  },
  artOutcome: { typeLabel: "ART Outcome", family: "direction", shape: "diamond", glyph: "outcome" },
  piOutcome: { typeLabel: "PI Outcome", family: "direction", shape: "diamond", glyph: "outcome" },
  teamOutcome: {
    typeLabel: "Team Outcome",
    family: "direction",
    shape: "diamond",
    glyph: "outcome",
  },
  investmentStrategy: {
    typeLabel: "Investment Strategy",
    family: "direction",
    shape: "document",
    glyph: "budget",
  },
  productVision: {
    typeLabel: "Product Vision",
    family: "direction",
    shape: "document",
    glyph: "vision",
  },
  realizedValue: {
    typeLabel: "Customer and Business Value",
    family: "assurance",
    shape: "parallelogram",
    glyph: "value",
  },
  roi: {
    typeLabel: "Return on Investment",
    family: "assurance",
    shape: "parallelogram",
    glyph: "return",
  },
  teamCapability: {
    typeLabel: "AI-Native Team Capability",
    family: "scope",
    shape: "component",
    glyph: "capability",
  },
  aiValueArchitect: {
    typeLabel: "AI Value Architect",
    family: "scope",
    shape: "ellipse",
    glyph: "architect",
  },
  piOutcomePlanning: {
    typeLabel: "PI Outcome Planning",
    family: "coordination",
    shape: "event",
    glyph: "plan-outcomes",
  },
  piOutcomePlanningBoard: {
    typeLabel: "PI Outcome Planning Board",
    family: "coordination",
    shape: "document",
    glyph: "board",
  },
  senseAndRespond: {
    typeLabel: "Sense and Respond",
    family: "coordination",
    shape: "event",
    glyph: "pulse-cycle",
  },
  customerDemo: {
    typeLabel: "Customer Demo",
    family: "coordination",
    shape: "event",
    glyph: "demo",
  },
  hypothesis: {
    typeLabel: "Hypothesis",
    family: "discovery",
    shape: "diamond",
    glyph: "hypothesis",
  },
  experiment: {
    typeLabel: "Experiment",
    family: "discovery",
    shape: "hexagon",
    glyph: "experiment",
  },
  aiPrototype: {
    typeLabel: "Prototype",
    family: "discovery",
    shape: "component",
    glyph: "prototype",
  },
  evidence: { typeLabel: "Evidence", family: "discovery", shape: "document", glyph: "evidence" },
  insight: { typeLabel: "Insight", family: "discovery", shape: "document", glyph: "insight" },
  intent: { typeLabel: "Intent", family: "direction", shape: "document", glyph: "intent" },
  specification: {
    typeLabel: "Specification",
    family: "direction",
    shape: "document",
    glyph: "requirement",
  },
  context: { typeLabel: "Context", family: "systems", shape: "document", glyph: "context" },
  curatedData: {
    typeLabel: "Curated Data",
    family: "systems",
    shape: "cylinder",
    glyph: "curated-data",
  },
  aiInnovationPipeline: {
    typeLabel: "AI Innovation Pipeline",
    family: "systems",
    shape: "component",
    glyph: "pipeline",
  },
  aiPipelineStage: {
    typeLabel: "AI Pipeline Stage",
    family: "systems",
    shape: "event",
    glyph: "stage",
  },
  aiWorkflow: {
    typeLabel: "AI-Empowered Workflow",
    family: "systems",
    shape: "component",
    glyph: "workflow",
  },
  sharedPlatform: {
    typeLabel: "Shared Platform",
    family: "systems",
    shape: "component",
    glyph: "platform",
  },
  aiAgent: { typeLabel: "AI Agent", family: "systems", shape: "hexagon", glyph: "agent" },
  aiModel: { typeLabel: "AI Model", family: "systems", shape: "component", glyph: "model" },
  aiGovernance: {
    typeLabel: "AI Governance and Ethics",
    family: "coordination",
    shape: "group",
    glyph: "shield",
  },
  embeddedPolicy: {
    typeLabel: "Embedded Policy",
    family: "coordination",
    shape: "document",
    glyph: "policy",
  },
  aiRisk: { typeLabel: "AI Risk", family: "coordination", shape: "diamond", glyph: "risk" },
  humanReview: { typeLabel: "Human Review", family: "assurance", shape: "event", glyph: "review" },
  aiEvaluation: {
    typeLabel: "AI Evaluation",
    family: "assurance",
    shape: "event",
    glyph: "evaluation",
  },
  leanGovernance: {
    typeLabel: "Lean Governance",
    family: "coordination",
    shape: "document",
    glyph: "governance",
  },
  portfolioKanban: {
    typeLabel: "Portfolio Kanban",
    family: "work",
    shape: "component",
    glyph: "board",
  },
  investmentHorizon: {
    typeLabel: "Investment Horizon",
    family: "direction",
    shape: "diamond",
    glyph: "horizon",
  },
  leanBusinessCase: {
    typeLabel: "Lean Business Case",
    family: "coordination",
    shape: "document",
    glyph: "business-case",
  },
  minimumViableProduct: {
    typeLabel: "Minimum Viable Product",
    family: "systems",
    shape: "component",
    glyph: "product",
  },
  enterpriseArchitecture: {
    typeLabel: "Enterprise Architecture",
    family: "systems",
    shape: "component",
    glyph: "architecture",
  },
  referenceArchitecture: {
    typeLabel: "Reference Architecture",
    family: "systems",
    shape: "document",
    glyph: "architecture",
  },
  supplierAgreement: {
    typeLabel: "Supplier Agreement",
    family: "coordination",
    shape: "document",
    glyph: "agreement",
  },
  supplierDeliverable: {
    typeLabel: "Supplier Deliverable",
    family: "systems",
    shape: "component",
    glyph: "product",
  },
  iterationGoal: {
    typeLabel: "Iteration Goal",
    family: "direction",
    shape: "diamond",
    glyph: "goal",
  },
  workAgreement: {
    typeLabel: "Working Agreement",
    family: "coordination",
    shape: "document",
    glyph: "agreement",
  },
  definitionOfDone: {
    typeLabel: "Definition of Done",
    family: "assurance",
    shape: "document",
    glyph: "checklist",
  },
  builtInQuality: {
    typeLabel: "Built-In Quality",
    family: "assurance",
    shape: "component",
    glyph: "shield",
  },
  testCase: { typeLabel: "Test Case", family: "assurance", shape: "document", glyph: "checklist" },
  defect: { typeLabel: "Defect", family: "work", shape: "rect", glyph: "defect" },
  devOps: { typeLabel: "DevOps", family: "systems", shape: "component", glyph: "continuous" },
  deploymentEnvironment: {
    typeLabel: "Deployment Environment",
    family: "systems",
    shape: "component",
    glyph: "platform",
  },
  release: { typeLabel: "Release", family: "coordination", shape: "event", glyph: "release" },
  valueStreamMap: {
    typeLabel: "Value Stream Map",
    family: "systems",
    shape: "document",
    glyph: "flow",
  },
  productStrategy: {
    typeLabel: "Product Strategy",
    family: "direction",
    shape: "document",
    glyph: "strategy",
  },
  persona: { typeLabel: "Persona", family: "scope", shape: "ellipse", glyph: "customer" },
  customerJourney: {
    typeLabel: "Customer Journey",
    family: "discovery",
    shape: "document",
    glyph: "journey",
  },
  customerResearch: {
    typeLabel: "Customer Research",
    family: "discovery",
    shape: "event",
    glyph: "review",
  },
  customerFeedback: {
    typeLabel: "Customer Feedback",
    family: "discovery",
    shape: "document",
    glyph: "feedback",
  },
  productDesign: {
    typeLabel: "Product Design",
    family: "discovery",
    shape: "document",
    glyph: "design",
  },
  designAlternative: {
    typeLabel: "Design Alternative",
    family: "discovery",
    shape: "component",
    glyph: "alternative",
  },
  productInnovation: {
    typeLabel: "Product Innovation",
    family: "discovery",
    shape: "component",
    glyph: "innovation",
  },
  marketingCampaign: {
    typeLabel: "Marketing Campaign",
    family: "work",
    shape: "component",
    glyph: "market",
  },
  goToMarket: {
    typeLabel: "Go-to-Market",
    family: "direction",
    shape: "document",
    glyph: "market",
  },
  adoptionPlan: {
    typeLabel: "Adoption Plan",
    family: "coordination",
    shape: "document",
    glyph: "adoption",
  },
  solutionComponent: {
    typeLabel: "Solution Component",
    family: "systems",
    shape: "component",
    glyph: "architecture",
  },
  solutionIntent: {
    typeLabel: "Solution Intent",
    family: "direction",
    shape: "document",
    glyph: "context",
  },
  systemModel: {
    typeLabel: "System Model",
    family: "systems",
    shape: "component",
    glyph: "network",
  },
  systemInterface: {
    typeLabel: "System Interface",
    family: "systems",
    shape: "component",
    glyph: "interface",
  },
  integrationPlan: {
    typeLabel: "Integration Plan",
    family: "coordination",
    shape: "document",
    glyph: "merge",
  },
  complianceRequirement: {
    typeLabel: "Compliance Requirement",
    family: "coordination",
    shape: "document",
    glyph: "policy",
  },
  integratedDelivery: {
    typeLabel: "Coordinate and Deliver",
    family: "systems",
    shape: "component",
    glyph: "merge",
  },
  operatingModel: {
    typeLabel: "Operating Model",
    family: "scope",
    shape: "document",
    glyph: "operating-model",
  },
  leanAgileMindset: {
    typeLabel: "Lean-Agile Mindset",
    family: "direction",
    shape: "document",
    glyph: "mindset",
  },
  coreValue: {
    typeLabel: "SAFe Core Value",
    family: "direction",
    shape: "diamond",
    glyph: "core-value",
  },
  leanAgilePrinciple: {
    typeLabel: "Lean-Agile Principle",
    family: "direction",
    shape: "diamond",
    glyph: "principle",
  },
  implementationRoadmap: {
    typeLabel: "Implementation Roadmap",
    family: "coordination",
    shape: "document",
    glyph: "roadmap",
  },
  implementationStep: {
    typeLabel: "Implementation Step",
    family: "coordination",
    shape: "event",
    glyph: "step",
  },
  changeInitiative: {
    typeLabel: "Change Initiative",
    family: "work",
    shape: "hexagon",
    glyph: "epic",
  },
  guidingCoalition: {
    typeLabel: "Guiding Coalition",
    family: "scope",
    shape: "group",
    glyph: "team",
  },
  leanAgileCenterOfExcellence: {
    typeLabel: "Lean-Agile Center of Excellence",
    family: "scope",
    shape: "group",
    glyph: "network",
  },
  communityOfPractice: {
    typeLabel: "Community of Practice",
    family: "scope",
    shape: "group",
    glyph: "team",
  },
  assessment: { typeLabel: "Assessment", family: "discovery", shape: "event", glyph: "assessment" },
  improvementAction: {
    typeLabel: "Improvement Action",
    family: "work",
    shape: "rect",
    glyph: "improve",
  },
  learningPlan: {
    typeLabel: "Learning Plan",
    family: "discovery",
    shape: "document",
    glyph: "learning",
  },
  coachingPlan: {
    typeLabel: "Coaching Plan",
    family: "discovery",
    shape: "document",
    glyph: "coaching",
  },
  agileManagementTeam: {
    typeLabel: "Agile Management Team",
    family: "scope",
    shape: "group",
    glyph: "team",
  },
  aiEmpoweredAgility: {
    typeLabel: "AI-Empowered Agility",
    family: "systems",
    shape: "component",
    glyph: "augmented",
  },
  teamActivity: {
    typeLabel: "AI-Native Team Activity",
    family: "coordination",
    shape: "event",
    glyph: "pulse-cycle",
  },
  aiDecision: {
    typeLabel: "AI Decision Record",
    family: "coordination",
    shape: "document",
    glyph: "decision",
  },
} as const satisfies Record<
  string,
  { typeLabel: string; family: SafeFamily; shape: NodeShape; glyph: SafeGlyphName }
>);
export type SafeKind = keyof typeof SAFE_TYPES;

const aliases = Object.freeze({
  aiNativeArt: "art",
  aiNativeTeam: "agileTeam",
  outcomeRoadmap: "roadmap",
} as const);
const aliasLabels = Object.freeze({
  aiNativeArt: "AI-Native ART",
  aiNativeTeam: "AI-Native Team",
  outcomeRoadmap: "Outcome Roadmap",
});
const safeSystems = new Set(["safe", "safe-core", "safe-ai"]);

function localIdentity(type: SafeTypeIdentity, fallbackSystemId?: string): string | undefined {
  let system = type.systemId ?? fallbackSystemId;
  if (system !== undefined && !safeSystems.has(system)) return;
  let id = type.localTypeId ?? type.id;
  if (!id) return;
  const colon = id.indexOf(":");
  if (colon >= 0) {
    const prefix = id.slice(0, colon);
    if (!safeSystems.has(prefix) || (system !== undefined && prefix !== system)) return;
    system ??= prefix;
    id = id.slice(colon + 1);
  }
  // A namespaced ID may establish origin, but an unrelated ID prefix cannot override it.
  const qualified = type.id?.indexOf(":") ?? -1;
  if (qualified >= 0) {
    const prefix = type.id!.slice(0, qualified);
    if (!safeSystems.has(prefix) || (system !== undefined && prefix !== system)) return;
    system ??= prefix;
  }
  return system && safeSystems.has(system) ? id : undefined;
}

export function safeKind(type: SafeTypeIdentity, fallbackSystemId?: string): SafeKind | undefined {
  const id = localIdentity(type, fallbackSystemId);
  if (!id) return;
  const canonical = Object.hasOwn(aliases, id) ? aliases[id as keyof typeof aliases] : id;
  return Object.hasOwn(SAFE_TYPES, canonical) ? (canonical as SafeKind) : undefined;
}

export interface SafeTypeStyle extends Pick<NodeType, "shape" | "color" | "fill" | "icon"> {
  family: SafeFamily;
  typeLabel: string;
}

/** Defaults only. The compositor applies authored overrides after these values. */
export function safeTypeStyle(
  type: SafeTypeIdentity,
  fallbackSystemId?: string,
): SafeTypeStyle | undefined {
  const kind = safeKind(type, fallbackSystemId);
  if (!kind) return;
  const definition = SAFE_TYPES[kind],
    family = SAFE_FAMILIES[definition.family];
  const local = localIdentity(type, fallbackSystemId)!;
  const typeLabel = Object.hasOwn(aliasLabels, local)
    ? aliasLabels[local as keyof typeof aliasLabels]
    : definition.typeLabel;
  return {
    shape: definition.shape,
    color: family.color,
    fill: family.fill,
    icon: `safe-${kind}`,
    family: definition.family,
    typeLabel,
  };
}

/** Visible qualifications are authored facts, never a synthetic status or inferred test outcome. */
export function safeAuthoredLabels(
  type: SafeTypeIdentity,
  properties: Readonly<Properties>,
  fallbackSystemId?: string,
): string[] {
  const kind = safeKind(type, fallbackSystemId);
  if (!kind) return [];
  const labels: string[] = [];
  if (kind === "art" || kind === "agileTeam") {
    const model = properties.operatingModel;
    if (model === "Core" || model === "AI-Native") labels.push(model);
    else if (
      model === undefined &&
      /^(aiNativeArt|aiNativeTeam)$/.test(localIdentity(type, fallbackSystemId) ?? "")
    )
      labels.push("AI-Native");
  }
  if (
    ["safeRole", "safeEvent", "teamActivity", "deliveryPipelineStage", "aiPipelineStage"].includes(
      kind,
    )
  ) {
    const qualifier = properties.kind;
    if (typeof qualifier === "string" && qualifier.trim()) labels.push(qualifier.trim());
  }
  return labels;
}

type GlyphPrimitive = Pick<BpmnPrimitive, "tag" | "attrs">;
const glyphPath = (d: string, fill = "none"): GlyphPrimitive => ({
  tag: "path",
  attrs: { d, fill },
});
const glyphRect = (
  x: number,
  y: number,
  width: number,
  height: number,
  rx = 0.6,
): GlyphPrimitive => ({ tag: "rect", attrs: { x, y, width, height, rx } });
const glyphCircle = (cx: number, cy: number, r: number, filled = false): GlyphPrimitive => ({
  tag: "circle",
  attrs: { cx, cy, r, ...(filled ? { fill: "__ink__" } : {}) },
});

// Original line geometry in a centered 24 × 24 square. Shared motifs are deliberate;
// the full type caption distinguishes related concepts without inventing new states.
const page = () => [glyphPath("M -8,-10 H 3 L 8,-5 V 10 H -8 Z M 3,-10 V -5 H 8")];
const list = () => [
  glyphRect(-9, -10, 18, 20),
  glyphPath("M -5,-5 H -3 M 0,-5 H 5 M -5,0 H -3 M 0,0 H 5 M -5,5 H -3 M 0,5 H 5"),
];
const target = () => [glyphCircle(0, 0, 9), glyphCircle(0, 0, 5), glyphCircle(0, 0, 1, true)];
const person = () => [glyphCircle(0, -6, 3), glyphPath("M -7,10 V 6 Q -7,0 0,0 Q 7,0 7,6 V 10 Z")];
const team = () => [
  glyphCircle(0, -6, 2.8),
  glyphCircle(-7, -3, 2),
  glyphCircle(7, -3, 2),
  glyphPath(
    "M -5,8 V 5 Q -5,0 0,0 Q 5,0 5,5 V 8 Z M -5,8 H -10 V 5 Q -10,1 -7,1 M 5,8 H 10 V 5 Q 10,1 7,1",
  ),
  glyphPath("M -9,-8 Q 0,-12 9,-8 M -9,10 Q 0,12 9,10"),
];
const cube = () => [
  glyphPath("M 0,-10 L 9,-5 V 5 L 0,10 L -9,5 V -5 Z M -9,-5 L 0,0 L 9,-5 M 0,0 V 10"),
];
const train = () => [
  glyphPath(
    "M -10,-7 H 4 Q 10,-7 10,2 V 5 H -10 Z M -6,-7 V -1 H 0 V -7 M 3,-7 V -1 H 9 M -10,2 H 10",
  ),
  glyphCircle(-6, 8, 2),
  glyphCircle(6, 8, 2),
];
const calendar = () => [
  glyphRect(-9, -8, 18, 18, 1.5),
  glyphPath("M -9,-2 H 9 M -4,-11 V -5 M 4,-11 V -5"),
];
const loop = () => [
  glyphPath(
    "M -8,-5 C -1,-12 11,-7 9,1 M 6,-2 L 9,2 L 11,-3 M 8,6 C 1,12 -11,7 -9,-1 M -6,2 L -9,-2 L -11,3",
  ),
];
const shield = () => [glyphPath("M 0,-10 L 9,-6 V 0 Q 9,7 0,11 Q -9,7 -9,0 V -6 Z")];
const chart = () => [
  glyphRect(-10, 3, 4, 7, 0),
  glyphRect(-2, -2, 4, 12, 0),
  glyphRect(6, -8, 4, 18, 0),
];
const chip = () => [
  glyphRect(-6, -6, 12, 12, 1),
  glyphPath(
    "M -3,-10 V -6 M 3,-10 V -6 M -3,6 V 10 M 3,6 V 10 M -10,-3 H -6 M -10,3 H -6 M 6,-3 H 10 M 6,3 H 10",
  ),
];
const magnifier = () => [glyphCircle(-2, -2, 6), glyphPath("M 2,3 L 9,10")];
const speech = () => [
  glyphPath("M -10,-8 H 10 V 5 H -1 L -6,10 V 5 H -10 Z M -6,-3 H 6 M -6,1 H 2"),
];
const binoculars = () => [
  glyphCircle(-5, 4, 4),
  glyphCircle(5, 4, 4),
  glyphPath("M -9,3 L -7,-6 H -2 L -1,2 M 9,3 L 7,-6 H 2 L 1,2 M -1,-2 H 1"),
];
const foldedMap = () => [
  glyphPath(
    "M -10,-7 L -3,-10 L 3,-7 L 10,-10 V 7 L 3,10 L -3,7 L -10,10 Z M -3,-10 V 7 M 3,-7 V 10",
  ),
];
const arrows = () => [
  glyphPath("M -10,-7 H -5 L 1,0 L -5,7 H -10 L -4,0 Z M 0,-7 H 5 L 11,0 L 5,7 H 0"),
];
const pie = () => [glyphPath("M 0,-10 A 10,10 0 1 0 10,0 H 0 Z M 3,-10 A 10,10 0 0 1 10,-3 H 3 Z")];
const board = () => [
  glyphRect(-10, -9, 20, 18),
  glyphPath("M -3,-9 V 9 M 4,-9 V 9 M -8,-5 H -5 M -1,-2 H 2 M 6,2 H 8"),
];
const cardStack = () => [
  glyphPath("M -4,-6 V -10 H 10 V 4 H 6 M -7,-3 V -6 H 6 V 7 H 3"),
  glyphRect(-10, -3, 13, 13),
];
const robot = () => [
  glyphRect(-8, -6, 16, 13, 3),
  glyphCircle(-3, -1, 0.8, true),
  glyphCircle(3, -1, 0.8, true),
  glyphPath("M -3,3 H 3 M 0,-6 V -10 M -11,-2 V 3 M 11,-2 V 3"),
  glyphCircle(0, -10, 1, true),
];
const bulb = () => [
  glyphPath(
    "M -4,5 Q -4,2 -7,-1 C -11,-13 11,-13 7,-1 Q 4,2 4,5 Z M -4,8 H 4 M -2,11 H 2 M 0,5 V -1 M -3,-3 L 0,-1 L 3,-3",
  ),
];

const glyphDefinitions = {
  enterprise: [
    glyphRect(-9, -4, 6, 14, 0),
    glyphRect(-2, -10, 7, 20, 0),
    glyphRect(6, 0, 4, 10, 0),
    glyphPath("M 0,-6 H 2 M 0,-2 H 2 M 0,2 H 2 M 0,6 H 2 M -7,0 H -5 M -7,4 H -5"),
  ],
  portfolio: [
    glyphPath("M -10,-5 H -2 L 1,-1 H 10 V 10 H -10 Z M -7,-5 V -9 H 1 L 4,-5 H 10 V -1"),
  ],
  strategy: [
    glyphPath("M -10,-8 H 2 M -10,-3 H -2 M -10,2 H -4 M -10,7 H -5"),
    glyphCircle(5, 4, 6),
    glyphPath("M 5,-2 V 4 H 11"),
  ],
  vision: binoculars(),
  goal: target(),
  budget: pie(),
  guardrail: [glyphPath("M -10,-7 H 10 M -10,7 H 10 M -8,-10 V 10 M 8,-10 V 10 M -3,0 H 3")],
  governance: [...loop(), glyphRect(-4, -5, 8, 10), glyphPath("M -2,-2 H 2 M -2,1 H 2")],
  board: board(),
  horizon: [
    glyphPath("M -10,8 H 10 M -10,1 H 10 M -10,-6 H 10 M -7,4 V 8 M 0,-3 V 1 M 7,-10 V -6"),
  ],
  "business-case": [...page(), glyphCircle(-1, 2, 4), glyphPath("M -1,-2 V 2 H 3")],
  product: cube(),
  architecture: [
    glyphRect(-10, -9, 8, 7),
    glyphRect(3, -9, 7, 7),
    glyphRect(-4, 3, 8, 7),
    glyphPath("M -6,-2 V 0 H 6 V -2 M 0,0 V 3"),
  ],
  flow: arrows(),
  customer: [
    glyphCircle(0, 0, 11),
    glyphCircle(0, -4, 2.7),
    glyphPath("M -5,7 V 4 Q -5,0 0,0 Q 5,0 5,4 V 7 Z"),
  ],
  solution: [
    glyphPath(
      "M -4,-10 L 3,-6 V 2 L -4,6 L -11,2 V -6 Z M -11,-6 L -4,-2 L 3,-6 M -4,-2 V 6 M 3,-2 L 10,2 V 9 L 3,11 L -3,8 M 3,5 V 11 M 3,5 L 10,2",
    ),
  ],
  roadmap: foldedMap(),
  milestone: [glyphPath("M 0,-10 L 10,0 L 0,10 L -10,0 Z M 0,-5 V 5")],
  calendar: [...calendar(), glyphRect(-5, 2, 3, 3, 0), glyphRect(2, 2, 3, 3, 0)],
  iteration: [...calendar(), glyphPath("M -5,6 C -4,0 4,0 5,5 M 5,1 V 5 H 1 M 4,8 H -4")],
  objectives: list(),
  risk: [glyphPath("M 0,-10 L 11,9 H -11 Z M 0,-3 V 2"), glyphCircle(0, 6, 0.75, true)],
  "solution-train": [...train(), glyphPath("M -10,-11 H 4 M -10,-9 H 5")],
  train: train(),
  team: team(),
  agreement: [
    glyphPath(
      "M -2,3 L -6,7 Q -11,11 -11,5 Q -11,2 -6,-2 L -3,-5 Q 1,-9 4,-6 M 2,-3 L 6,-7 Q 11,-11 11,-5 Q 11,-2 6,2 L 3,5 Q -1,9 -4,6 M -4,4 L 4,-4",
    ),
  ],
  "pulse-cycle": [...loop(), glyphPath("M -6,0 H -3 L -1,-4 L 2,4 L 4,0 H 7")],
  backlog: [
    glyphPath("M -10,-11 V 11 M 10,-11 V 11"),
    glyphRect(-6, -9, 12, 4, 0),
    glyphRect(-6, -2, 12, 4, 0),
    glyphRect(-6, 5, 12, 4, 0),
  ],
  epic: cardStack(),
  capability: [
    glyphRect(-10, 3, 6, 7, 0),
    glyphRect(-3, -3, 6, 13, 0),
    glyphRect(4, -10, 6, 20, 0),
    glyphPath("M -3,3 H 3 M 4,-3 H 10 M 4,3 H 10"),
  ],
  feature: [
    glyphRect(-10, -8, 20, 16, 1),
    glyphRect(-6, -4, 5, 5, 0.5),
    glyphPath("M 2,-3 H 6 M 2,1 H 6 M -6,5 H 6"),
  ],
  story: [glyphRect(-9, -9, 18, 18, 1), glyphPath("M -5,-4 H 5 M -5,0 H 5 M -5,4 H 1")],
  enabler: [glyphPath("M -9,8 L 2,-3 Q -1,-9 5,-10 L 4,-5 L 8,-4 L 10,-9 Q 12,-2 7,1 L -4,11 Z")],
  requirement: [...page(), glyphPath("M -4,-3 H 3 M -4,1 H 3 M -4,5 H 0")],
  person: person(),
  continuous: [
    glyphPath(
      "M 0,0 C -4,-10 -13,-7 -10,1 C -7,10 -2,4 0,0 C 4,-10 13,-7 10,1 C 7,10 2,4 0,0 M 6,-6 L 10,-6 L 10,-2 M -6,6 H -10 V 2",
    ),
  ],
  stage: [glyphRect(-5, -8, 10, 16), glyphPath("M -11,0 H -5 M 5,0 H 11 M 8,-3 L 11,0 L 8,3")],
  runway: [glyphPath("M -10,-7 H 10 M -10,7 H 10 M -9,0 H -5 M -2,0 H 2 M 5,0 H 9")],
  measure: [
    glyphRect(-11, -7, 22, 14),
    glyphPath("M -7,-7 V -1 M -3,-7 V -3 M 1,-7 V -1 M 5,-7 V -3 M 9,-7 V -1"),
  ],
  metric: chart(),
  value: [glyphPath("M -10,-9 V 10 H 10 M -7,5 L -2,0 L 2,2 L 9,-7 M 4,-7 H 9 V -2")],
  return: [...pie(), glyphPath("M -7,5 H 1 M -2,2 L 1,5 L -2,8")],
  outcome: [
    glyphCircle(-1, 1, 8),
    glyphCircle(-1, 1, 4),
    glyphPath("M -1,1 L 10,-10 M 4,-10 H 10 V -4"),
  ],
  architect: [
    glyphCircle(-4, -6, 3),
    glyphPath("M -10,10 V 5 Q -10,0 -4,0 Q 0,0 2,4"),
    glyphCircle(6, 5, 4),
    glyphCircle(6, 5, 1, true),
  ],
  "plan-outcomes": [...loop(), glyphCircle(0, 0, 5), glyphCircle(0, 0, 1, true)],
  demo: [
    glyphRect(-10, -10, 20, 14),
    glyphPath("M -3,8 H 3 M 0,4 V 8"),
    glyphCircle(0, -5, 2),
    glyphPath("M -4,1 Q 0,-4 4,1"),
  ],
  hypothesis: [glyphPath("M -5,-5 C -6,-12 7,-12 6,-5 Q 6,-2 0,1 V 4"), glyphCircle(0, 9, 1, true)],
  experiment: [
    glyphPath(
      "M -4,-10 H 4 M -2,-10 V -2 L -9,8 Q -10,10 -7,10 H 7 Q 10,10 9,8 L 2,-2 V -10 M -5,4 H 5",
    ),
  ],
  prototype: [glyphRect(-9, -9, 18, 18), glyphPath("M -9,-3 H 9 M -3,-3 V 9 M 1,1 H 5 M 1,5 H 5")],
  evidence: [
    ...page(),
    glyphPath(
      "M -5,-5 H -1 M -5,-1 H 0 M -5,3 H -2 M 2,6 L 5,3 Q 9,-1 11,3 Q 12,6 8,9 L 6,11 M 4,9 L 7,6",
    ),
  ],
  insight: bulb(),
  intent: [
    glyphPath("M -10,-4 V -10 H -4 M 4,-10 H 10 V -4 M 10,4 V 10 H 4 M -4,10 H -10 V 4"),
    glyphCircle(0, 0, 4),
    glyphCircle(0, 0, 1, true),
  ],
  context: [
    glyphPath("M -10,-5 L 0,-10 L 10,-5 L 0,0 Z M -10,1 L 0,6 L 10,1 M -10,6 L 0,11 L 10,6"),
  ],
  "curated-data": [
    glyphPath("M -10,-3 H 10 L 3,4 V 10 L -3,7 V 4 Z"),
    glyphCircle(-6, -8, 1, true),
    glyphCircle(0, -9, 1, true),
    glyphRect(5, -9, 2, 2, 0),
  ],
  pipeline: [
    glyphRect(-11, -4, 3, 8, 0),
    glyphRect(-6.25, -4, 3, 8, 0),
    glyphRect(-1.5, -4, 3, 8, 0),
    glyphRect(3.25, -4, 3, 8, 0),
    glyphRect(8, -4, 3, 8, 0),
    glyphPath("M -8,0 H -6.25 M -3.25,0 H -1.5 M 1.5,0 H 3.25 M 6.25,0 H 8"),
  ],
  workflow: [
    glyphRect(-10, -9, 7, 6),
    glyphRect(3, 3, 7, 6),
    glyphPath("M -6,-3 V 6 H 3 M 0,3 L 3,6 L 0,9 M -3,-6 H 6 V 3"),
  ],
  platform: [
    glyphRect(-10, -9, 20, 7),
    glyphRect(-10, 2, 20, 7),
    glyphCircle(-6, -5.5, 0.7, true),
    glyphCircle(-6, 5.5, 0.7, true),
    glyphPath("M -1,-5.5 H 6 M -1,5.5 H 6"),
  ],
  agent: robot(),
  model: [...chip(), glyphPath("M -3,3 L 0,-3 L 3,3 Z")],
  shield: shield(),
  policy: [...shield(), glyphPath("M -4,-3 H 4 M -4,1 H 4 M -2,5 H 2")],
  review: [
    glyphCircle(-4, -6, 2.7),
    glyphPath("M -10,10 V 5 Q -10,0 -4,0 Q -1,0 0,2"),
    glyphCircle(5, 4, 4),
    glyphPath("M 8,7 L 11,10"),
  ],
  evaluation: [
    glyphRect(-9, -9, 12, 12, 1),
    glyphPath("M -6,-11 V -9 M 0,-11 V -9 M -11,-6 H -9 M -11,0 H -9 M -6,3 V 5"),
    glyphCircle(5, 5, 4),
    glyphPath("M 8,8 L 11,11 M -5,-5 H -1 M -5,-1 H -1"),
  ],
  decision: [
    ...page(),
    glyphPath("M -5,-4 H 0 M -5,0 H -1 M -5,4 H -1 M 5,2 L 10,6 L 5,10 L 0,6 Z"),
  ],
  alternative: [
    glyphPath(
      "M -8,0 H -2 L 5,-7 H 10 M 6,-10 L 10,-7 L 6,-4 M -2,0 L 5,7 H 10 M 6,4 L 10,7 L 6,10",
    ),
  ],
  network: [
    glyphCircle(0, 0, 3),
    glyphCircle(-8, -7, 2),
    glyphCircle(8, -7, 2),
    glyphCircle(-8, 7, 2),
    glyphCircle(8, 7, 2),
    glyphPath("M -6,-5 L -2,-2 M 6,-5 L 2,-2 M -6,5 L -2,2 M 6,5 L 2,2"),
  ],
  interface: [
    glyphPath("M -5,-10 V -3 M 5,-10 V -3 M -8,-3 H 8 V 1 Q 8,7 0,7 Q -8,7 -8,1 Z M 0,7 V 11"),
  ],
  merge: [
    glyphPath(
      "M -10,-8 H -6 Q -1,-8 0,0 Q 1,8 6,8 H 10 M -10,8 H -6 Q -1,8 0,0 Q 1,-8 6,-8 H 10 M 7,-11 L 10,-8 L 7,-5 M 7,5 L 10,8 L 7,11",
    ),
  ],
  checklist: [
    glyphRect(-10, -9, 4, 4, 0),
    glyphRect(-10, -2, 4, 4, 0),
    glyphRect(-10, 5, 4, 4, 0),
    glyphPath("M -2,-7 H 10 M -2,0 H 10 M -2,7 H 10"),
  ],
  defect: [
    glyphRect(-5, -6, 10, 15, 5),
    glyphPath(
      "M -4,-6 L -7,-10 M 4,-6 L 7,-10 M -10,-2 H -5 M 5,-2 H 10 M -10,4 H -5 M 5,4 H 10 M -8,10 L -4,7 M 8,10 L 4,7 M 0,-2 V 7",
    ),
  ],
  release: [...cube(), glyphPath("M 3,-10 H 10 V -3 M 10,-10 L 3,-3")],
  market: [
    glyphPath("M -10,-3 H -5 L 8,-9 V 7 L -5,2 H -10 Z M -5,2 L -3,10 H 1 L -1,3 M 11,-5 V 3"),
  ],
  adoption: [
    glyphCircle(-8, 8, 2),
    glyphPath("M -6,8 H 4 Q 10,8 10,2 Q 10,-4 4,-4 H -3 M -3,-8 V 1 M -3,-8 L -9,-5 L -3,-2"),
  ],
  journey: [
    glyphCircle(-8, -7, 2),
    glyphCircle(8, 7, 2),
    glyphPath("M -6,-7 H 4 Q 10,-7 10,-1 Q 10,3 4,3 H -4 Q -10,3 -10,8 H 6"),
  ],
  feedback: speech(),
  design: [
    glyphPath("M -5,-9 L 1,-3 L -5,3 L -11,-3 Z M 5,-9 L 11,-3 L 5,3 L -1,-3 Z"),
    glyphCircle(0, 6, 2),
    glyphPath("M -4,11 Q 0,6 4,11"),
  ],
  innovation: [
    glyphPath("M -9,2 L 0,6 L 9,2 V 8 L 0,11 L -9,8 Z M 0,6 V 11"),
    glyphPath("M -3,0 Q -3,-2 -5,-4 Q -8,-11 0,-11 Q 8,-11 5,-4 Q 3,-2 3,0 Z M -2,3 H 2"),
  ],
  "operating-model": [
    glyphPath("M -10,-7 H 10 M -10,0 H 10 M -10,7 H 10"),
    glyphCircle(-4, -7, 2, true),
    glyphCircle(5, 0, 2, true),
    glyphCircle(-1, 7, 2, true),
  ],
  mindset: [
    glyphPath(
      "M -10,-9 H -5 L 0,-5 L -5,-1 H -10 M 1,-9 H 6 L 11,-5 L 6,-1 H 1 M -9,3 H 9 M -9,7 H 5 M -9,11 H 0",
    ),
  ],
  "core-value": [
    glyphPath("M -10,-4 V -10 H -4 M 4,-10 H 10 V -4 M 10,4 V 10 H 4 M -4,10 H -10 V 4"),
    glyphCircle(0, 0, 1.5, true),
  ],
  principle: [
    glyphPath("M -3,-10 H 3 M -6,-6 H 6 M -10,-2 H 10 M -10,2 H 10 M -6,6 H 6 M -3,10 H 3"),
  ],
  step: [glyphPath("M -10,9 H -4 V 3 H 2 V -3 H 8 V -9 M 4,-9 H 8 V -5")],
  assessment: [...magnifier(), glyphPath("M -5,-5 H 1 M -5,-1 H 1 M -5,3 H -2")],
  improve: [glyphPath("M -9,9 L -3,3 L 1,6 L 10,-7 M 3,-7 H 10 V 0")],
  learning: [
    glyphPath(
      "M -10,-8 Q -5,-10 0,-6 Q 5,-10 10,-8 V 8 Q 5,6 0,10 Q -5,6 -10,8 Z M 0,-6 V 10 M -7,-3 H -3 M 3,-3 H 7",
    ),
  ],
  coaching: [
    glyphCircle(-6, 4, 2.7),
    glyphPath("M -11,11 Q -6,5 -1,11 M -2,-10 H 10 V 0 H 3 L -1,4 V 0 H -2 Z M 2,-6 H 6"),
  ],
  augmented: [
    glyphCircle(-6, -5, 2.6),
    glyphPath("M -11,10 V 5 Q -11,0 -6,0 Q -3,0 -2,3"),
    glyphRect(1, -6, 10, 10, 2),
    glyphCircle(4, -2, 0.6, true),
    glyphCircle(8, -2, 0.6, true),
    glyphPath("M 4,1 H 8 M 6,-6 V -10 M 1,8 H 11"),
  ],
} as const satisfies Record<string, readonly GlyphPrimitive[]>;
type SafeGlyphName = keyof typeof glyphDefinitions;

export interface SafeGlyphOptions {
  /** Center of the glyph, not its top-left corner. */
  x: number;
  y: number;
  size: number;
  color: string;
  /** Reserved for compositor symmetry; these original glyphs need no SVG IDs. */
  instanceId?: string;
}

export function safeGlyph(kind: SafeKind | string, options: SafeGlyphOptions): BpmnPrimitive[] {
  const canonical = Object.hasOwn(aliases, kind) ? aliases[kind as keyof typeof aliases] : kind;
  if (!Object.hasOwn(SAFE_TYPES, canonical)) return [];
  const { x, y, size, color } = options;
  if (![x, y, size].every(Number.isFinite) || size <= 0) return [];
  const definition = SAFE_TYPES[canonical as SafeKind];
  return glyphDefinitions[definition.glyph].map((mark, index) => ({
    tag: mark.tag,
    part: `safe-${canonical}-${definition.glyph}-${index}`,
    outline: false,
    attrs: {
      fill: "none",
      stroke: color,
      "stroke-width": 1.8,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      ...mark.attrs,
      ...(mark.attrs.fill === "__ink__" ? { fill: color } : {}),
      transform: `translate(${x} ${y}) scale(${size / 24})`,
    },
  }));
}

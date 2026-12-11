import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeType, Properties } from "./contracts.js";
/** Original editor notation informed by official framework motifs; no poster SVG paths are reused. */
export interface SafeTypeIdentity {
    id?: string;
    systemId?: string;
    localTypeId?: string;
}
export declare const SAFE_FAMILIES: Readonly<{
    scope: Readonly<{
        label: "Scope and organization";
        fill: "#E8EDF4";
        color: "#52657C";
    }>;
    direction: Readonly<{
        label: "Strategy and outcomes";
        fill: "#FFF0CB";
        color: "#947016";
    }>;
    work: Readonly<{
        label: "Work and backlogs";
        fill: "#E4EEFC";
        color: "#466DAB";
    }>;
    systems: Readonly<{
        label: "Systems and flow";
        fill: "#DEF1EF";
        color: "#357C77";
    }>;
    coordination: Readonly<{
        label: "Coordination and governance";
        fill: "#F0E7F8";
        color: "#79529A";
    }>;
    discovery: Readonly<{
        label: "Discovery and evidence";
        fill: "#FBE8DC";
        color: "#A15E37";
    }>;
    assurance: Readonly<{
        label: "Quality and measures";
        fill: "#E5F0DF";
        color: "#557942";
    }>;
}>;
export type SafeFamily = keyof typeof SAFE_FAMILIES;
/** Canonical IDs own style identity; translated labels and palette categories do not. */
export declare const SAFE_TYPES: Readonly<{
    readonly enterprise: {
        readonly typeLabel: "Enterprise";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "enterprise";
    };
    readonly portfolio: {
        readonly typeLabel: "Portfolio";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "portfolio";
    };
    readonly portfolioStrategy: {
        readonly typeLabel: "Portfolio Strategy";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "strategy";
    };
    readonly portfolioVision: {
        readonly typeLabel: "Portfolio Vision";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "vision";
    };
    readonly strategicTheme: {
        readonly typeLabel: "Strategic Theme";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "goal";
    };
    readonly leanBudget: {
        readonly typeLabel: "Lean Budget";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "budget";
    };
    readonly budgetGuardrail: {
        readonly typeLabel: "Budget Guardrail";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "guardrail";
    };
    readonly developmentValueStream: {
        readonly typeLabel: "Development Value Stream";
        readonly family: "systems";
        readonly shape: "group";
        readonly glyph: "flow";
    };
    readonly operationalValueStream: {
        readonly typeLabel: "Operational Value Stream";
        readonly family: "systems";
        readonly shape: "parallelogram";
        readonly glyph: "flow";
    };
    readonly customer: {
        readonly typeLabel: "Customer";
        readonly family: "scope";
        readonly shape: "ellipse";
        readonly glyph: "customer";
    };
    readonly product: {
        readonly typeLabel: "Product";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "product";
    };
    readonly solution: {
        readonly typeLabel: "Solution";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "solution";
    };
    readonly roadmap: {
        readonly typeLabel: "Roadmap";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "roadmap";
    };
    readonly milestone: {
        readonly typeLabel: "Milestone";
        readonly family: "coordination";
        readonly shape: "diamond";
        readonly glyph: "milestone";
    };
    readonly solutionTrain: {
        readonly typeLabel: "Solution Train";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "solution-train";
    };
    readonly art: {
        readonly typeLabel: "Agile Release Train";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "train";
    };
    readonly agileTeam: {
        readonly typeLabel: "Agile Team";
        readonly family: "scope";
        readonly shape: "rounded";
        readonly glyph: "team";
    };
    readonly portfolioBacklog: {
        readonly typeLabel: "Portfolio Backlog";
        readonly family: "work";
        readonly shape: "document";
        readonly glyph: "backlog";
    };
    readonly solutionTrainBacklog: {
        readonly typeLabel: "Solution Train Backlog";
        readonly family: "work";
        readonly shape: "document";
        readonly glyph: "backlog";
    };
    readonly artBacklog: {
        readonly typeLabel: "ART Backlog";
        readonly family: "work";
        readonly shape: "document";
        readonly glyph: "backlog";
    };
    readonly teamBacklog: {
        readonly typeLabel: "Team Backlog";
        readonly family: "work";
        readonly shape: "document";
        readonly glyph: "backlog";
    };
    readonly epic: {
        readonly typeLabel: "Epic";
        readonly family: "work";
        readonly shape: "hexagon";
        readonly glyph: "epic";
    };
    readonly capability: {
        readonly typeLabel: "Capability";
        readonly family: "work";
        readonly shape: "hexagon";
        readonly glyph: "capability";
    };
    readonly feature: {
        readonly typeLabel: "Feature";
        readonly family: "work";
        readonly shape: "rect";
        readonly glyph: "feature";
    };
    readonly story: {
        readonly typeLabel: "Story";
        readonly family: "work";
        readonly shape: "rounded";
        readonly glyph: "story";
    };
    readonly enabler: {
        readonly typeLabel: "Enabler";
        readonly family: "work";
        readonly shape: "rect";
        readonly glyph: "enabler";
    };
    readonly nfr: {
        readonly typeLabel: "Nonfunctional Requirement";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "requirement";
    };
    readonly pi: {
        readonly typeLabel: "Planning Interval";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "calendar";
    };
    readonly iteration: {
        readonly typeLabel: "Iteration";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "iteration";
    };
    readonly piObjective: {
        readonly typeLabel: "PI Objective";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "objectives";
    };
    readonly risk: {
        readonly typeLabel: "Risk";
        readonly family: "coordination";
        readonly shape: "diamond";
        readonly glyph: "risk";
    };
    readonly safeEvent: {
        readonly typeLabel: "SAFe Event";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "calendar";
    };
    readonly artPlanningBoard: {
        readonly typeLabel: "ART Planning Board";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "board";
    };
    readonly safeRole: {
        readonly typeLabel: "SAFe Role";
        readonly family: "scope";
        readonly shape: "ellipse";
        readonly glyph: "person";
    };
    readonly continuousDeliveryPipeline: {
        readonly typeLabel: "Continuous Delivery Pipeline";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "continuous";
    };
    readonly deliveryPipelineStage: {
        readonly typeLabel: "Delivery Pipeline Stage";
        readonly family: "systems";
        readonly shape: "event";
        readonly glyph: "stage";
    };
    readonly architecturalRunway: {
        readonly typeLabel: "Architectural Runway";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "runway";
    };
    readonly objective: {
        readonly typeLabel: "Objective";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "goal";
    };
    readonly keyResult: {
        readonly typeLabel: "Key Result";
        readonly family: "assurance";
        readonly shape: "rect";
        readonly glyph: "measure";
    };
    readonly metric: {
        readonly typeLabel: "Metric";
        readonly family: "assurance";
        readonly shape: "parallelogram";
        readonly glyph: "metric";
    };
    readonly portfolioOutcome: {
        readonly typeLabel: "Portfolio Outcome";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "outcome";
    };
    readonly artOutcome: {
        readonly typeLabel: "ART Outcome";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "outcome";
    };
    readonly piOutcome: {
        readonly typeLabel: "PI Outcome";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "outcome";
    };
    readonly teamOutcome: {
        readonly typeLabel: "Team Outcome";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "outcome";
    };
    readonly investmentStrategy: {
        readonly typeLabel: "Investment Strategy";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "budget";
    };
    readonly productVision: {
        readonly typeLabel: "Product Vision";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "vision";
    };
    readonly realizedValue: {
        readonly typeLabel: "Customer and Business Value";
        readonly family: "assurance";
        readonly shape: "parallelogram";
        readonly glyph: "value";
    };
    readonly roi: {
        readonly typeLabel: "Return on Investment";
        readonly family: "assurance";
        readonly shape: "parallelogram";
        readonly glyph: "return";
    };
    readonly teamCapability: {
        readonly typeLabel: "AI-Native Team Capability";
        readonly family: "scope";
        readonly shape: "component";
        readonly glyph: "capability";
    };
    readonly aiValueArchitect: {
        readonly typeLabel: "AI Value Architect";
        readonly family: "scope";
        readonly shape: "ellipse";
        readonly glyph: "architect";
    };
    readonly piOutcomePlanning: {
        readonly typeLabel: "PI Outcome Planning";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "plan-outcomes";
    };
    readonly piOutcomePlanningBoard: {
        readonly typeLabel: "PI Outcome Planning Board";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "board";
    };
    readonly senseAndRespond: {
        readonly typeLabel: "Sense and Respond";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "pulse-cycle";
    };
    readonly customerDemo: {
        readonly typeLabel: "Customer Demo";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "demo";
    };
    readonly hypothesis: {
        readonly typeLabel: "Hypothesis";
        readonly family: "discovery";
        readonly shape: "diamond";
        readonly glyph: "hypothesis";
    };
    readonly experiment: {
        readonly typeLabel: "Experiment";
        readonly family: "discovery";
        readonly shape: "hexagon";
        readonly glyph: "experiment";
    };
    readonly aiPrototype: {
        readonly typeLabel: "Prototype";
        readonly family: "discovery";
        readonly shape: "component";
        readonly glyph: "prototype";
    };
    readonly evidence: {
        readonly typeLabel: "Evidence";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "evidence";
    };
    readonly insight: {
        readonly typeLabel: "Insight";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "insight";
    };
    readonly intent: {
        readonly typeLabel: "Intent";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "intent";
    };
    readonly specification: {
        readonly typeLabel: "Specification";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "requirement";
    };
    readonly context: {
        readonly typeLabel: "Context";
        readonly family: "systems";
        readonly shape: "document";
        readonly glyph: "context";
    };
    readonly curatedData: {
        readonly typeLabel: "Curated Data";
        readonly family: "systems";
        readonly shape: "cylinder";
        readonly glyph: "curated-data";
    };
    readonly aiInnovationPipeline: {
        readonly typeLabel: "AI Innovation Pipeline";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "pipeline";
    };
    readonly aiPipelineStage: {
        readonly typeLabel: "AI Pipeline Stage";
        readonly family: "systems";
        readonly shape: "event";
        readonly glyph: "stage";
    };
    readonly aiWorkflow: {
        readonly typeLabel: "AI-Empowered Workflow";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "workflow";
    };
    readonly sharedPlatform: {
        readonly typeLabel: "Shared Platform";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "platform";
    };
    readonly aiAgent: {
        readonly typeLabel: "AI Agent";
        readonly family: "systems";
        readonly shape: "hexagon";
        readonly glyph: "agent";
    };
    readonly aiModel: {
        readonly typeLabel: "AI Model";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "model";
    };
    readonly aiGovernance: {
        readonly typeLabel: "AI Governance and Ethics";
        readonly family: "coordination";
        readonly shape: "group";
        readonly glyph: "shield";
    };
    readonly embeddedPolicy: {
        readonly typeLabel: "Embedded Policy";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "policy";
    };
    readonly aiRisk: {
        readonly typeLabel: "AI Risk";
        readonly family: "coordination";
        readonly shape: "diamond";
        readonly glyph: "risk";
    };
    readonly humanReview: {
        readonly typeLabel: "Human Review";
        readonly family: "assurance";
        readonly shape: "event";
        readonly glyph: "review";
    };
    readonly aiEvaluation: {
        readonly typeLabel: "AI Evaluation";
        readonly family: "assurance";
        readonly shape: "event";
        readonly glyph: "evaluation";
    };
    readonly leanGovernance: {
        readonly typeLabel: "Lean Governance";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "governance";
    };
    readonly portfolioKanban: {
        readonly typeLabel: "Portfolio Kanban";
        readonly family: "work";
        readonly shape: "component";
        readonly glyph: "board";
    };
    readonly investmentHorizon: {
        readonly typeLabel: "Investment Horizon";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "horizon";
    };
    readonly leanBusinessCase: {
        readonly typeLabel: "Lean Business Case";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "business-case";
    };
    readonly minimumViableProduct: {
        readonly typeLabel: "Minimum Viable Product";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "product";
    };
    readonly enterpriseArchitecture: {
        readonly typeLabel: "Enterprise Architecture";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "architecture";
    };
    readonly referenceArchitecture: {
        readonly typeLabel: "Reference Architecture";
        readonly family: "systems";
        readonly shape: "document";
        readonly glyph: "architecture";
    };
    readonly supplierAgreement: {
        readonly typeLabel: "Supplier Agreement";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "agreement";
    };
    readonly supplierDeliverable: {
        readonly typeLabel: "Supplier Deliverable";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "product";
    };
    readonly iterationGoal: {
        readonly typeLabel: "Iteration Goal";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "goal";
    };
    readonly workAgreement: {
        readonly typeLabel: "Working Agreement";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "agreement";
    };
    readonly definitionOfDone: {
        readonly typeLabel: "Definition of Done";
        readonly family: "assurance";
        readonly shape: "document";
        readonly glyph: "checklist";
    };
    readonly builtInQuality: {
        readonly typeLabel: "Built-In Quality";
        readonly family: "assurance";
        readonly shape: "component";
        readonly glyph: "shield";
    };
    readonly testCase: {
        readonly typeLabel: "Test Case";
        readonly family: "assurance";
        readonly shape: "document";
        readonly glyph: "checklist";
    };
    readonly defect: {
        readonly typeLabel: "Defect";
        readonly family: "work";
        readonly shape: "rect";
        readonly glyph: "defect";
    };
    readonly devOps: {
        readonly typeLabel: "DevOps";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "continuous";
    };
    readonly deploymentEnvironment: {
        readonly typeLabel: "Deployment Environment";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "platform";
    };
    readonly release: {
        readonly typeLabel: "Release";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "release";
    };
    readonly valueStreamMap: {
        readonly typeLabel: "Value Stream Map";
        readonly family: "systems";
        readonly shape: "document";
        readonly glyph: "flow";
    };
    readonly productStrategy: {
        readonly typeLabel: "Product Strategy";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "strategy";
    };
    readonly persona: {
        readonly typeLabel: "Persona";
        readonly family: "scope";
        readonly shape: "ellipse";
        readonly glyph: "customer";
    };
    readonly customerJourney: {
        readonly typeLabel: "Customer Journey";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "journey";
    };
    readonly customerResearch: {
        readonly typeLabel: "Customer Research";
        readonly family: "discovery";
        readonly shape: "event";
        readonly glyph: "review";
    };
    readonly customerFeedback: {
        readonly typeLabel: "Customer Feedback";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "feedback";
    };
    readonly productDesign: {
        readonly typeLabel: "Product Design";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "design";
    };
    readonly designAlternative: {
        readonly typeLabel: "Design Alternative";
        readonly family: "discovery";
        readonly shape: "component";
        readonly glyph: "alternative";
    };
    readonly productInnovation: {
        readonly typeLabel: "Product Innovation";
        readonly family: "discovery";
        readonly shape: "component";
        readonly glyph: "innovation";
    };
    readonly marketingCampaign: {
        readonly typeLabel: "Marketing Campaign";
        readonly family: "work";
        readonly shape: "component";
        readonly glyph: "market";
    };
    readonly goToMarket: {
        readonly typeLabel: "Go-to-Market";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "market";
    };
    readonly adoptionPlan: {
        readonly typeLabel: "Adoption Plan";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "adoption";
    };
    readonly solutionComponent: {
        readonly typeLabel: "Solution Component";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "architecture";
    };
    readonly solutionIntent: {
        readonly typeLabel: "Solution Intent";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "context";
    };
    readonly systemModel: {
        readonly typeLabel: "System Model";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "network";
    };
    readonly systemInterface: {
        readonly typeLabel: "System Interface";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "interface";
    };
    readonly integrationPlan: {
        readonly typeLabel: "Integration Plan";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "merge";
    };
    readonly complianceRequirement: {
        readonly typeLabel: "Compliance Requirement";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "policy";
    };
    readonly integratedDelivery: {
        readonly typeLabel: "Coordinate and Deliver";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "merge";
    };
    readonly operatingModel: {
        readonly typeLabel: "Operating Model";
        readonly family: "scope";
        readonly shape: "document";
        readonly glyph: "operating-model";
    };
    readonly leanAgileMindset: {
        readonly typeLabel: "Lean-Agile Mindset";
        readonly family: "direction";
        readonly shape: "document";
        readonly glyph: "mindset";
    };
    readonly coreValue: {
        readonly typeLabel: "SAFe Core Value";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "core-value";
    };
    readonly leanAgilePrinciple: {
        readonly typeLabel: "Lean-Agile Principle";
        readonly family: "direction";
        readonly shape: "diamond";
        readonly glyph: "principle";
    };
    readonly implementationRoadmap: {
        readonly typeLabel: "Implementation Roadmap";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "roadmap";
    };
    readonly implementationStep: {
        readonly typeLabel: "Implementation Step";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "step";
    };
    readonly changeInitiative: {
        readonly typeLabel: "Change Initiative";
        readonly family: "work";
        readonly shape: "hexagon";
        readonly glyph: "epic";
    };
    readonly guidingCoalition: {
        readonly typeLabel: "Guiding Coalition";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "team";
    };
    readonly leanAgileCenterOfExcellence: {
        readonly typeLabel: "Lean-Agile Center of Excellence";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "network";
    };
    readonly communityOfPractice: {
        readonly typeLabel: "Community of Practice";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "team";
    };
    readonly assessment: {
        readonly typeLabel: "Assessment";
        readonly family: "discovery";
        readonly shape: "event";
        readonly glyph: "assessment";
    };
    readonly improvementAction: {
        readonly typeLabel: "Improvement Action";
        readonly family: "work";
        readonly shape: "rect";
        readonly glyph: "improve";
    };
    readonly learningPlan: {
        readonly typeLabel: "Learning Plan";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "learning";
    };
    readonly coachingPlan: {
        readonly typeLabel: "Coaching Plan";
        readonly family: "discovery";
        readonly shape: "document";
        readonly glyph: "coaching";
    };
    readonly agileManagementTeam: {
        readonly typeLabel: "Agile Management Team";
        readonly family: "scope";
        readonly shape: "group";
        readonly glyph: "team";
    };
    readonly aiEmpoweredAgility: {
        readonly typeLabel: "AI-Empowered Agility";
        readonly family: "systems";
        readonly shape: "component";
        readonly glyph: "augmented";
    };
    readonly teamActivity: {
        readonly typeLabel: "AI-Native Team Activity";
        readonly family: "coordination";
        readonly shape: "event";
        readonly glyph: "pulse-cycle";
    };
    readonly aiDecision: {
        readonly typeLabel: "AI Decision Record";
        readonly family: "coordination";
        readonly shape: "document";
        readonly glyph: "decision";
    };
}>;
export type SafeKind = keyof typeof SAFE_TYPES;
export declare function safeKind(type: SafeTypeIdentity, fallbackSystemId?: string): SafeKind | undefined;
export interface SafeTypeStyle extends Pick<NodeType, "shape" | "color" | "fill" | "icon"> {
    family: SafeFamily;
    typeLabel: string;
}
/** Defaults only. The compositor applies authored overrides after these values. */
export declare function safeTypeStyle(type: SafeTypeIdentity, fallbackSystemId?: string): SafeTypeStyle | undefined;
/** Visible qualifications are authored facts, never a synthetic status or inferred test outcome. */
export declare function safeAuthoredLabels(type: SafeTypeIdentity, properties: Readonly<Properties>, fallbackSystemId?: string): string[];
export interface SafeGlyphOptions {
    /** Center of the glyph, not its top-left corner. */
    x: number;
    y: number;
    size: number;
    color: string;
    /** Reserved for compositor symmetry; these original glyphs need no SVG IDs. */
    instanceId?: string;
}
export declare function safeGlyph(kind: SafeKind | string, options: SafeGlyphOptions): BpmnPrimitive[];

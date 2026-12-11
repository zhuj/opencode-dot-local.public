import type { Entity, Operation, Relationship } from "../contracts.js";

interface DemoSample {
  id: string;
  name: string;
  profileId: string;
  operations: Operation[];
}

interface ViewLayout {
  id: string;
  name?: string;
  rows: string[][];
}

function entity(
  id: string,
  type: string,
  label: string,
  properties: Entity["properties"] = {},
  ports?: Entity["ports"],
): Entity {
  return { id, type, label, properties, ...(ports ? { ports } : {}) };
}

function relation(
  id: string,
  type: string,
  sourceId: string,
  targetId: string,
  details: Pick<Relationship, "sourcePortId" | "targetPortId"> = {},
  properties: Relationship["properties"] = {},
): Relationship {
  return { id, type, sourceId, targetId, properties, ...details };
}

function diagramOperations(
  entities: Entity[],
  relationships: Relationship[],
  views: ViewLayout[],
): Operation[] {
  const operations: Operation[] = [
    ...entities.map((entity) => ({ kind: "createEntity" as const, entity })),
    ...relationships.map((relationship) => ({ kind: "createRelationship" as const, relationship })),
  ];
  for (const view of views) {
    if (view.name) operations.push({ kind: "createView", viewId: view.id, name: view.name });
    const localEntities = new Set<string>();
    for (const [row, ids] of view.rows.entries()) {
      for (const [column, entityId] of ids.entries()) {
        if (!entityId) continue;
        localEntities.add(entityId);
        operations.push({
          kind: "addNodeOccurrence",
          viewId: view.id,
          occurrence: {
            id: `node-${entityId}`,
            entityId,
            x: 48 + column * 260,
            y: 54 + row * 148,
            width: 194,
            height: 76,
          },
        });
      }
    }
    for (const relationship of relationships) {
      if (!localEntities.has(relationship.sourceId) || !localEntities.has(relationship.targetId))
        continue;
      operations.push({
        kind: "addEdgeOccurrence",
        viewId: view.id,
        occurrence: {
          id: `edge-${relationship.id}`,
          relationshipId: relationship.id,
          sourceOccurrenceId: `node-${relationship.sourceId}`,
          targetOccurrenceId: `node-${relationship.targetId}`,
        },
      });
    }
  }
  return operations;
}

const coreEntities = [
  entity("operations", "portfolio", "Customer operations", {
    purpose: "Improve the service experience",
  }),
  entity("service", "developmentValueStream", "Digital support", {
    value: "Help customers find and track support",
  }),
  entity("support-train", "art", "Service experience ART", { cadence: "10 weeks" }),
  entity("support-team", "agileTeam", "Support experience team", { workingMethod: "SAFe Scrum" }),
  entity("case-improvement", "epic", "Faster case resolution", {
    benefitHypothesis: "Fewer customers contact support to check case status.",
    mvp: "Publish status and next steps for one case type.",
    status: "Implementing",
  }),
  entity(
    "case-status",
    "feature",
    "Case status timeline",
    {
      benefitHypothesis: "Customers can see what happens next.",
      acceptanceCriteria: "Show the latest status and expected next action.",
      status: "Ready",
    },
    [
      {
        id: "objective",
        label: "Contributes to objective",
        direction: "out",
        side: "bottom",
        property: "acceptanceCriteria",
        edgeTypes: ["contributesTo"],
      },
    ],
  ),
  entity("status-card", "story", "Show the latest status", {
    points: 3,
    persona: "Support customer",
    need: "See progress",
    benefit: "Avoid an extra call",
  }),
  entity("status-feed", "enabler", "Normalize status events", {
    scope: "Feature",
    kind: "Architecture",
  }),
  entity("winter-pi", "pi", "Winter planning interval", {
    startDate: "2027-01-11",
    endDate: "2027-03-21",
  }),
  entity("first-iteration", "iteration", "First iteration", {
    startDate: "2027-01-11",
    endDate: "2027-01-24",
  }),
  entity("fewer-calls", "piObjective", "Reduce status calls", {
    scope: "Team",
    commitment: "Committed",
    plannedBusinessValue: 8,
  }),
  entity("event-delay", "risk", "Event feed delay", {
    impact: "Medium",
    disposition: "Owned",
    response: "Review lead time with the integration owner.",
  }),
];

const coreRelations = [
  relation("portfolio-stream", "organizes", "operations", "service"),
  relation("stream-train", "organizes", "service", "support-train"),
  relation("train-team", "organizes", "support-train", "support-team"),
  relation("train-pi", "schedules", "support-train", "winter-pi"),
  relation("pi-iteration", "schedules", "winter-pi", "first-iteration"),
  relation("epic-feature", "decomposesInto", "case-improvement", "case-status"),
  relation("feature-story", "decomposesInto", "case-status", "status-card"),
  relation("feed-timeline", "enables", "status-feed", "case-status"),
  relation("pi-feature", "plans", "winter-pi", "case-status"),
  relation("iteration-story", "plans", "first-iteration", "status-card"),
  relation("team-objective", "plans", "support-team", "fewer-calls"),
  relation("feature-objective", "contributesTo", "case-status", "fewer-calls", {
    sourcePortId: "objective",
  }),
  relation(
    "dependency",
    "dependsOn",
    "status-card",
    "status-feed",
    {},
    { rationale: "The card needs a consistent event schema." },
  ),
  relation("risk-feature", "threatens", "event-delay", "case-status"),
];

const aiEntities = [
  entity("support-portfolio", "portfolio", "Customer operations"),
  entity("support-train", "aiNativeArt", "Support products ART", { cadence: "10 weeks" }),
  entity("case-team", "aiNativeTeam", "Case assistance team"),
  entity("support-product", "product", "Support workspace"),
  entity("portfolio-result", "portfolioOutcome", "Lower resolution effort", {
    category: "Operational efficiency",
    ambition: "Roofshot",
    status: "Committed",
  }),
  entity("art-result", "artOutcome", "Resolve requests faster", {
    category: "Operational efficiency",
    timeframe: "2027 investment cycle",
  }),
  entity("pi-result", "piOutcome", "Reduce triage time", { timeframe: "Winter PI" }),
  entity("team-result", "teamOutcome", "Shorten case preparation", { timeframe: "Winter PI" }, [
    {
      id: "key-results",
      label: "Key results",
      direction: "out",
      side: "bottom",
      edgeTypes: ["measuredBy"],
    },
  ]),
  entity("preparation-time", "keyResult", "Median preparation time", {
    baseline: 12,
    target: 8,
    unit: "minutes",
  }),
  entity("summary-feature", "feature", "Reviewed case summary", {
    status: "In progress",
    acceptanceCriteria: "Check case references before use.",
  }),
  entity("summary-story", "story", "Show source references", { points: 3 }),
  entity("summary-trial", "experiment", "Evaluate assisted drafts", {
    method: "Compare preparation time on approved sample cases.",
  }),
  entity("summary-bet", "hypothesis", "Drafts reduce reading time", {
    successCriterion: "Median preparation time falls to eight minutes.",
  }),
  entity("summary-evidence", "evidence", "Trial observations", {
    source: "Approved sample cases",
    finding: "Reviewers recorded time and citation accuracy.",
  }),
  entity("support-pipeline", "aiInnovationPipeline", "Support AI pipeline"),
  entity("discovery-stage", "aiPipelineStage", "Discover", { kind: "Discover" }),
  entity("specification-stage", "aiPipelineStage", "Specify", { kind: "Specify" }),
  entity("build-stage", "aiPipelineStage", "Build", { kind: "Build" }),
  entity("validation-stage", "aiPipelineStage", "Validate", { kind: "Validate" }),
  entity("release-stage", "aiPipelineStage", "Release", { kind: "Release" }),
  entity(
    "draft-workflow",
    "aiWorkflow",
    "Draft and review flow",
    {
      purpose: "Prepare a case summary for a support specialist.",
      oversight: "Specialist approves the draft before publication.",
    },
    [
      {
        id: "agent",
        label: "Drafting agent",
        direction: "out",
        side: "right",
        edgeTypes: ["uses"],
      },
    ],
  ),
  entity("draft-agent", "aiAgent", "Case summary agent", { autonomy: "Approval required" }),
  entity("draft-model", "aiModel", "Approved summarizer", { version: "1.2", approved: true }),
  entity("approved-cases", "curatedData", "Approved sample cases", {
    classification: "Internal",
    version: "2027.01",
  }),
  entity("citation-evaluation", "aiEvaluation", "Source accuracy check", {
    method: "Compare draft facts to cited records.",
    threshold: "Each claim linked to its source.",
  }),
  entity("specialist-review", "humanReview", "Specialist approval", {
    criteria: "Draft accurately reflects case facts.",
  }),
  entity("scope-policy", "embeddedPolicy", "Review before publication", {
    pillar: "Responsible AI",
    rule: "Require support specialist approval before publication.",
  }),
  entity("risk-incorrect", "aiRisk", "Unsupported case claim", {
    impact: "High",
    response: "Require citations and a human reviewer.",
  }),
];

const aiRelations = [
  relation("portfolio-scope", "setsOutcome", "support-portfolio", "portfolio-result"),
  relation("art-scope", "setsOutcome", "support-train", "art-result"),
  relation("team-scope", "setsOutcome", "case-team", "team-result"),
  relation("train-team", "organizes", "support-train", "case-team"),
  relation("train-product", "organizedAround", "support-train", "support-product"),
  relation("portfolio-art", "refinesOutcome", "portfolio-result", "art-result"),
  relation("art-pi", "refinesOutcome", "art-result", "pi-result"),
  relation("pi-team", "refinesOutcome", "pi-result", "team-result"),
  relation("team-results", "measuredBy", "team-result", "preparation-time", {
    sourcePortId: "key-results",
  }),
  relation("pi-feature", "prioritizes", "pi-result", "summary-feature"),
  relation("result-trial", "prioritizes", "team-result", "summary-trial"),
  relation("feature-story", "decomposesInto", "summary-feature", "summary-story"),
  relation("trial-test", "testsHypothesis", "summary-trial", "summary-bet"),
  relation("trial-evidence", "produces", "summary-trial", "summary-evidence"),
  relation("evidence-outcomes", "informs", "summary-evidence", "team-result"),
  relation("train-pipeline", "usesPipeline", "support-train", "support-pipeline"),
  relation("pipeline-discovery", "containsStage", "support-pipeline", "discovery-stage"),
  relation("pipeline-specification", "containsStage", "support-pipeline", "specification-stage"),
  relation("pipeline-build", "containsStage", "support-pipeline", "build-stage"),
  relation("pipeline-validation", "containsStage", "support-pipeline", "validation-stage"),
  relation("pipeline-release", "containsStage", "support-pipeline", "release-stage"),
  relation("discover-specify", "nextStage", "discovery-stage", "specification-stage"),
  relation("specify-build", "nextStage", "specification-stage", "build-stage"),
  relation("build-validate", "nextStage", "build-stage", "validation-stage"),
  relation("validate-release", "nextStage", "validation-stage", "release-stage"),
  relation("stage-workflow", "runsWorkflow", "validation-stage", "draft-workflow"),
  relation("workflow-feature", "produces", "draft-workflow", "summary-feature"),
  relation("workflow-agent", "uses", "draft-workflow", "draft-agent", { sourcePortId: "agent" }),
  relation("agent-model", "uses", "draft-agent", "draft-model"),
  relation("agent-data", "uses", "draft-agent", "approved-cases"),
  relation("eval-data", "uses", "citation-evaluation", "approved-cases"),
  relation("eval-model", "validates", "citation-evaluation", "draft-model"),
  relation("policy-workflow", "governs", "scope-policy", "draft-workflow"),
  relation("policy-risk", "mitigates", "scope-policy", "risk-incorrect"),
  relation("review-feature", "validates", "specialist-review", "summary-feature"),
  relation("review-risk", "mitigates", "specialist-review", "risk-incorrect"),
  relation("eval-evidence", "produces", "citation-evaluation", "summary-evidence"),
  relation("review-evidence", "produces", "specialist-review", "summary-evidence"),
  relation("risk-feature", "threatens", "risk-incorrect", "summary-feature"),
];

export const safeDemoSamples: DemoSample[] = [
  {
    id: "safe-core-demo",
    name: "Plan a support release",
    profileId: "safe-core",
    operations: diagramOperations(coreEntities, coreRelations, [
      {
        id: "main",
        rows: [
          ["operations", "service", "support-train", "support-team"],
          ["case-improvement", "case-status", "status-card", "status-feed"],
          ["winter-pi", "fewer-calls", "first-iteration", "event-delay"],
        ],
      },
    ]),
  },
  {
    id: "safe-ai-demo",
    name: "Trace an AI-assisted outcome",
    profileId: "safe-ai",
    operations: diagramOperations(aiEntities, aiRelations, [
      {
        id: "main",
        rows: [
          ["portfolio-result", "art-result", "pi-result", "team-result"],
          ["support-portfolio", "support-train", "summary-feature", "preparation-time"],
          ["support-product", "case-team", "summary-story"],
        ],
      },
      {
        id: "learning",
        name: "Experiment and feedback",
        rows: [
          ["pi-result", "team-result", "preparation-time"],
          ["summary-feature", "summary-trial", "summary-bet"],
          ["", "summary-evidence"],
        ],
      },
      {
        id: "pipeline",
        name: "AI pipeline and assurance",
        rows: [
          ["support-pipeline", "validation-stage", "draft-workflow", "draft-agent"],
          ["scope-policy", "citation-evaluation", "approved-cases", "draft-model"],
          ["risk-incorrect", "specialist-review", "summary-evidence", "summary-feature"],
        ],
      },
      {
        id: "lifecycle",
        name: "Innovation lifecycle",
        rows: [
          ["", "", "support-pipeline"],
          [
            "discovery-stage",
            "specification-stage",
            "build-stage",
            "validation-stage",
            "release-stage",
          ],
        ],
      },
    ]),
  },
];

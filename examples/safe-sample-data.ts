const project = "example-project";
const goal = "example-goal";
const feature = "example-feature";
const queue = "example-queue";
const portfolio = "example-portfolio";
const valueStream = "example-value-stream";
const art = "example-art";
const team = "example-team";
const pi = "example-pi";
const iteration = "example-iteration";
const coreObjective = "example-pi-objective";
const outcome = "example-recovery-outcome";
const keyResult = "example-recovery-key-result";

const base = (id: string, title: string) => ({
  id,
  name: id,
  title,
  description: title,
  createdAt: new Date("2026-10-15T12:00:00.000Z"),
  updatedAt: new Date("2026-10-15T12:00:00.000Z"),
  retiredAt: null,
  tags: { example: "true" },
  metadata: {},
});

/** Optional planning records for the same project and feature as the default seed. */
export const safeSampleData = [
  {
    type: "safe_portfolio",
    object: {
      ...base(portfolio, "Local developer tooling portfolio"),
      relations: { projects: [project] },
    },
    body: "Illustrative portfolio for local developer tooling, starting with the existing object framework project.\n",
  },
  {
    type: "safe_value_stream",
    object: {
      ...base(valueStream, "Local knowledge delivery"),
      kind: "development",
      relations: { portfolio },
    },
    body: "Develop tools for finding and rebuilding project knowledge stored in local files.\n",
  },
  {
    type: "safe_art",
    object: {
      ...base(art, "Object framework ART"),
      relations: { valueStream, project },
    },
    body: "Coordinate discovery and delivery for the seeded object framework project.\n",
  },
  {
    type: "safe_team",
    object: {
      ...base(team, "Retrieval and recovery team"),
      relations: { art, queues: [queue] },
    },
    body: "Use the existing delivery queue for executable work, with stages and verification recorded on work items.\n",
  },
  {
    type: "safe_pi",
    object: {
      ...base(pi, "Illustrative retrieval and recovery PI"),
      startsOn: "2026-11-02",
      endsOn: "2027-01-08",
      mode: "hybrid",
      relations: { art },
    },
    body: "This example combines a Core PI objective with a recovery outcome and team key result. Dates are illustrative.\n",
  },
  {
    type: "safe_iteration",
    object: {
      ...base(iteration, "First retrieval iteration"),
      startsOn: "2026-11-02",
      endsOn: "2026-11-13",
      relations: { pi },
    },
    body: "An illustrative planning window for the team's first recovery and retrieval work.\n",
  },
  {
    type: "safe_objective",
    object: {
      ...base(coreObjective, "Make hybrid retrieval usable after recovery"),
      kind: "pi-objective",
      commitment: "uncommitted",
      plannedBusinessValue: 6,
      relations: {
        pi,
        team,
        goals: [goal],
        features: [feature],
        acceptanceTests: ["example-acceptance-test"],
      },
    },
    body: "An illustrative uncommitted planning objective. The planned value is an example estimate. The linked test defines a check, and no actual value or passing result is recorded.\n",
  },
  {
    type: "safe_objective",
    object: {
      ...base(outcome, "Restore usable search after local index loss"),
      kind: "outcome",
      relations: { art, goals: [goal], decisions: ["example-adr"] },
    },
    body: "Proposed ART outcome for rebuilding retrieval from authoritative Markdown after an index loss.\n",
  },
  {
    type: "safe_objective",
    object: {
      ...base(keyResult, "Restore retrieval in an isolated recovery drill"),
      kind: "key-result",
      metric: { unit: "minutes", target: 15, direction: "at-most" },
      relations: { pi, team, parent: outcome, goals: [goal] },
    },
    body: "Illustrative recovery target to measure in an isolated drill. No baseline, observation, or achievement is recorded.\n",
  },
  {
    type: "safe_risk",
    object: {
      ...base("example-recovery-risk", "Interrupted rebuild delays retrieval recovery"),
      roam: "mitigated",
      mitigation:
        "Plan a disposable recovery drill and confirm interrupted runs can resume safely.",
      relations: { pi, team },
    },
    body: "The mitigation is an illustrative plan. Review the existing [source cancellation work item](../work-items/example-work.md) as possible follow-up. No recovery drill has been recorded.\n",
  },
  {
    type: "safe_assignment",
    object: {
      ...base("example-feature-placement", "Place hybrid retrieval in the first iteration"),
      relations: { pi, team, iteration, feature, objectives: [coreObjective, keyResult] },
      wsjf: {
        cohort: "example-art-feature-estimates",
        businessValue: 5,
        timeCriticality: 3,
        riskReductionOpportunityEnablement: 6,
        jobSize: 4,
      },
    },
    body: "Illustrative relative estimates for one PI cohort. The existing feature owns its intent.\n",
  },
  {
    type: "safe_capability",
    object: {
      ...base("example-recovery-capability", "Recover and search local knowledge"),
      relations: { valueStream, features: [feature], goals: [goal] },
    },
    body: "Group retrieval work around the ability to restore and search project knowledge after losing the derived index.\n",
  },
] as const;

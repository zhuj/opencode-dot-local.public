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

const retrievalExperimentProcedure = {
  setup: "Use a disposable seeded vault with the sample architecture records and a fresh index.",
  protocol: [
    "Search for architecture records with topN=5 and a filter for decisions and contracts.",
    "Count the distinct results and check each result type against the filter.",
  ],
  acceptanceCriteria: [
    { id: "bounded-results", text: "At most five distinct records are returned." },
    { id: "type-filter", text: "Every result belongs to one of the requested types." },
  ],
};

export const sampleData = [
  {
    type: "project",
    object: {
      ...base("example-project", "Filesystem object framework"),
      relations: { partOf: null },
    },
    body: "# Filesystem object framework\n\nMarkdown files remain authoritative. SQLite holds a rebuildable search index.\n",
  },
  {
    type: "project_goal",
    object: {
      ...base("example-goal", "Recover search from source files"),
      relations: { project: "example-project", partOf: null },
    },
    body: "Rebuild metadata and vectors from the object directory after a restart.\n",
  },
  {
    type: "prr",
    object: {
      ...base("example-prr", "Project requirements for object retrieval"),
      requirements: { scope: "Reliable retrieval from authoritative Markdown", status: "proposed" },
      relations: {
        project: "example-project",
        partOf: null,
        dependsOn: [],
        commitment: { goals: ["example-goal"] },
      },
    },
    body: "# Problem and users\n\nTool clients need reliable retrieval without making the search index authoritative.\n\n## Outcomes and scope\n\nFind distinct matching objects and rebuild search from source files. The response-time target is an open question; the example invents no measured baseline.\n\n## Requirements\n\nREQ-001: A top-N query must return at most N distinct objects within the requested types. See scenario_acceptance_criteria/example-criteria.\n\n## Exclusions and assumptions\n\nThis record does not require cloud synchronization. Availability of embedding models is an assumption to validate.\n\n## Acceptance\n\nThis seeded proposal illustrates the record shape. No stakeholder acceptance or passing verification is claimed.\n",
  },
  {
    type: "feature",
    object: {
      ...base("example-feature", "Hybrid object retrieval"),
      relations: {
        project: "example-project",
        commitment: { goals: ["example-goal"], requirements: ["example-prr"] },
      },
    },
    body: "Combine full-text BM25 ranks and semantic cosine ranks, filtered by object type.\n",
  },
  {
    type: "scenario",
    object: {
      ...base("example-scenario", "Find related architecture objects"),
      relations: {
        project: "example-project",
        partOf: null,
        dependsOn: [],
        commitment: { features: ["example-feature"], requirements: ["example-prr"] },
      },
    },
    body: "A tool client searches architectural decisions and contracts using a natural-language query.\n",
  },
  {
    type: "scenario_acceptance_criteria",
    object: {
      ...base("example-criteria", "Return distinct matching objects"),
      relations: { scenario: "example-scenario", dependsOn: [], requirements: ["example-prr"] },
    },
    body: "Given topN=5, return at most five distinct objects whose types belong to the requested subset.\n",
  },
  {
    type: "experiment",
    object: {
      ...base("example-experiment", "Investigate bounded architecture retrieval"),
      relations: {
        project: "example-project",
        goals: ["example-goal"],
        features: ["example-feature"],
        scenarios: ["example-scenario"],
        scenarioAcceptanceCriteria: ["example-criteria"],
      },
      procedure: retrievalExperimentProcedure,
    },
    body: "Use a separate run record to compare search behavior after a change to the index.\n",
  },
  {
    type: "experiment_run",
    object: {
      ...base("example-experiment-run", "Illustrative retrieval experiment run"),
      relations: { experiment: "example-experiment" },
      procedure: retrievalExperimentProcedure,
      runAt: "2026-10-15T12:00:00Z",
      report:
        "## Illustrative report\n\nThis seeded record demonstrates an aborted run. No query or measurement was performed.",
      verdict: "aborted",
      criterionResults: [
        { criterionId: "bounded-results", status: "not-assessed" },
        { criterionId: "type-filter", status: "not-assessed" },
      ],
    },
    body: "This is an authoring example, not evidence of search behavior.\n",
  },
  {
    type: "adr",
    object: {
      ...base("example-adr", "Keep files authoritative"),
      relations: {
        commitment: { scenarios: ["example-scenario"], requirements: ["example-prr"] },
        partOf: null,
        dependsOn: [],
      },
    },
    body: "# Decision\n\nDerive SQLite metadata, FTS, and vectors from Markdown. Accept eventual search indexing.\n",
  },
  {
    type: "contract",
    object: {
      ...base("example-contract", "Object search contract"),
      relations: { partOf: null, dependsOn: [], commitsTo: ["example-adr"] },
    },
    body: "Input: query, mode, optional types, topN. Output: matching objects, checksums, scores, and excerpts.\n",
  },
  {
    type: "interface",
    object: {
      ...base("example-interface", "MCP object tools"),
      relations: {
        partOf: null,
        dependsOn: [],
        usedBy: ["example-contract"],
        commitsTo: ["example-adr"],
      },
    },
    body: "Expose generated CRUD/list tools and shared search, resync, status, and definition tools.\n",
  },
  {
    type: "entity",
    object: {
      ...base("example-entity", "Indexed object"),
      relations: {
        partOf: null,
        dependsOn: [],
        usedBy: ["example-contract"],
        usedIn: ["example-interface"],
        commitsTo: ["example-adr"],
      },
    },
    body: "Identify each indexed object by type and id. Store its source checksum and embedding rows.\n",
  },
  {
    type: "unit_test",
    object: {
      ...base("example-unit-test", "Chunk overlap and coverage"),
      relations: {
        partOf: null,
        dependsOn: [],
        relatesTo: ["example-scenario-test"],
        commitsTo: ["example-entity"],
      },
    },
    body: "Check that chunk zero contains the whole file and positive chunks overlap by ten percent.\n",
  },
  {
    type: "scenario_test",
    object: {
      ...base("example-scenario-test", "Search through MCP"),
      relations: {
        partOf: null,
        dependsOn: [],
        relatesTo: ["example-acceptance-test"],
        commitsTo: ["example-interface"],
      },
    },
    body: "Create objects through MCP, synchronize the index, and verify filtered semantic search.\n",
  },
  {
    type: "acceptance_test",
    object: {
      ...base("example-acceptance-test", "Verify distinct top-N results"),
      relations: { partOf: null, dependsOn: [], commitsTo: ["example-criteria"] },
    },
    body: "Multiple chunks from one file must occupy only one position in object search results.\n",
  },
  {
    type: "memory",
    object: {
      ...base("example-memory", "Source-authoritative knowledge boundary"),
      category: "architecture",
      status: "draft",
      scope: ["src/lib/**", "src/subsystems/memory/**"],
      labels: ["source-authority", "application-boundary"],
      confidence: "medium",
      reviewAfter: "",
      relations: {
        buildsOn: [],
        supersedes: [],
        contradicts: [],
        relatedTo: [],
        implements: [],
        constrains: [],
        motivatedBy: [],
        validatedBy: [],
      },
    },
    body: "# Architecture\n\n## Structure\n\nMemory schemas and specialized tools belong to the application layer; the reusable library receives their definitions through generic interfaces.\n\n## Evidence and Limits\n\nThis seeded draft illustrates the object shape. Inspect the current source before promoting it to active guidance.\n",
  },
  {
    type: "work_item",
    object: {
      ...base("example-work", "Review source cancellation"),
      outcome: "Confirm source reads preserve caller cancellation.",
      acceptance: ["Cancellation stops subsequent source reads."],
      status: "planned",
      nextAction: "Inspect the existing cancellation tests.",
      blockers: [],
      verification: { state: "not-run" },
      checkpoints: [],
      relations: { parent: null, dependencies: [] },
    },
    body: "This illustrative work item records an intended outcome, not evidence of executed tests.\n",
  },
  {
    type: "task_queue",
    object: {
      ...base("example-queue", "Framework delivery"),
      status: "active",
      relations: { project: "example-project" },
    },
    body: "Project-owned delivery queue. Create managed work items through tasks_create; each remains one authoritative workflow source.\n",
  },
] as const;

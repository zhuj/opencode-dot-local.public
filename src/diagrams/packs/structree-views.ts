import type { Profile, TypeOrigin, ViewType } from "../contracts.js";

/** Native v2 records only; historical Structree diagram objects are a different vocabulary. */
export const structreeViewNodeTypes = [
  "project",
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "scenario_acceptance_criteria",
  "experiment",
  "experiment_run",
  "adr",
  "contract",
  "interface",
  "entity",
  "unit_test",
  "scenario_test",
  "acceptance_test",
] as const;
type StructreeNodeType = (typeof structreeViewNodeTypes)[number];

const relations = (owner: StructreeNodeType, ...paths: string[]): string[] =>
  paths.map((path) => `rel-${owner}-${path.replaceAll(".", "-")}`);
const projectEdges = relations("project", "partOf");
const goalEdges = relations("project_goal", "project", "partOf");
const requirementEdges = relations(
  "prr",
  "project",
  "partOf",
  "dependsOn",
  "supersedes",
  "commitment.goals",
);
const featureEdges = relations("feature", "project", "commitment.requirements", "commitment.goals");
const scenarioEdges = relations(
  "scenario",
  "project",
  "partOf",
  "dependsOn",
  "commitment.features",
  "commitment.requirements",
);
const criterionEdges = relations(
  "scenario_acceptance_criteria",
  "scenario",
  "requirements",
  "dependsOn",
);
const experimentEdges = relations(
  "experiment",
  "project",
  "goals",
  "features",
  "scenarios",
  "scenarioAcceptanceCriteria",
);
const runEdges = relations("experiment_run", "experiment");
const decisionEdges = relations(
  "adr",
  "commitment.requirements",
  "commitment.scenarios",
  "partOf",
  "dependsOn",
);
const contractEdges = relations("contract", "partOf", "dependsOn", "commitsTo");
const interfaceEdges = relations("interface", "partOf", "dependsOn", "usedBy", "commitsTo");
const entityEdges = relations("entity", "partOf", "dependsOn", "usedBy", "usedIn", "commitsTo");
const unitTestEdges = relations("unit_test", "partOf", "dependsOn", "relatesTo", "commitsTo");
const scenarioTestEdges = relations(
  "scenario_test",
  "partOf",
  "dependsOn",
  "relatesTo",
  "commitsTo",
);
const acceptanceTestEdges = relations("acceptance_test", "partOf", "dependsOn", "commitsTo");
const planningEdges = [
  ...projectEdges,
  ...goalEdges,
  ...requirementEdges,
  ...featureEdges,
  ...scenarioEdges,
  ...criterionEdges,
];
const implementationEdges = [...decisionEdges, ...contractEdges, ...interfaceEdges, ...entityEdges];
const testEdges = [...unitTestEdges, ...scenarioTestEdges, ...acceptanceTestEdges];
const investigationEdges = [...experimentEdges, ...runEdges];

export interface StructreeViewPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  /** At least one real anchor type must exist in a partial mounted catalog. */
  readonly anchorTypes: readonly StructreeNodeType[];
  readonly nodeTypes: readonly StructreeNodeType[];
  readonly edgeTypes: readonly string[];
}

/** Stakeholder scopes are explicit. Query recipes choose instances within these scopes. */
export const structreeViewPresets: readonly StructreeViewPreset[] = [
  {
    id: "project-overview",
    label: "Project overview",
    anchorTypes: ["project"],
    description:
      "Review a project’s explicitly linked goals, requirements, features, scenarios and investigations before a planning or scope review.",
    nodeTypes: [
      "project",
      "project_goal",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "experiment",
      "experiment_run",
    ],
    edgeTypes: [...planningEdges, ...investigationEdges],
  },
  {
    id: "feature-traceability",
    label: "Feature traceability",
    anchorTypes: ["feature"],
    description:
      "Follow a feature’s declared goals and requirements through scenarios, acceptance criteria and test specifications. Review the technical commitments behind that trace.",
    nodeTypes: [
      "project",
      "project_goal",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "adr",
      "contract",
      "interface",
      "entity",
      "unit_test",
      "scenario_test",
      "acceptance_test",
    ],
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges],
  },
  {
    id: "requirements-coverage",
    label: "Requirements coverage",
    anchorTypes: ["prr"],
    description:
      "Review requirement decomposition and dependencies, then follow scenarios, criteria and test specifications to find gaps in recorded traceability.",
    nodeTypes: [
      "project",
      "project_goal",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "adr",
      "contract",
      "interface",
      "entity",
      "unit_test",
      "scenario_test",
      "acceptance_test",
    ],
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges],
  },
  {
    id: "scenario-verification",
    label: "Scenarios and verification",
    anchorTypes: ["scenario"],
    description:
      "Prepare acceptance reviews with scenario criteria, requirement commitments, linked test specifications and related investigations. Experiment runs retain their own evidence and verdicts.",
    nodeTypes: [
      "project",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "adr",
      "contract",
      "interface",
      "entity",
      "unit_test",
      "scenario_test",
      "acceptance_test",
      "experiment",
      "experiment_run",
    ],
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges, ...investigationEdges],
  },
  {
    id: "contracts-interfaces",
    label: "Contracts and interfaces",
    anchorTypes: ["contract", "interface"],
    description:
      "Review contract structure, interfaces, data entities and ADR commitments before integration changes. Follow explicit test links and the requirements or scenarios behind a decision.",
    nodeTypes: [
      "project",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "adr",
      "contract",
      "interface",
      "entity",
      "unit_test",
      "scenario_test",
      "acceptance_test",
    ],
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges],
  },
  {
    id: "change-impact",
    label: "Change impact",
    anchorTypes: structreeViewNodeTypes,
    description:
      "Start from a Structree object and inspect recorded dependencies, ownership and commitments to identify candidate review scope and follow-up checks.",
    nodeTypes: structreeViewNodeTypes,
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges, ...investigationEdges],
  },
  {
    id: "decisions-evidence",
    label: "Decisions and evidence",
    anchorTypes: ["adr"],
    description:
      "Review an ADR’s declared requirement and scenario commitments, the contracts, interfaces and entities that cite it, and linked test specifications. Inspect rationale in the source records.",
    nodeTypes: [
      "project",
      "project_goal",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "adr",
      "contract",
      "interface",
      "entity",
      "unit_test",
      "scenario_test",
      "acceptance_test",
    ],
    edgeTypes: [...planningEdges, ...implementationEdges, ...testEdges],
  },
  {
    id: "experiment-evidence",
    label: "Experiments and evidence",
    anchorTypes: ["experiment"],
    description:
      "Review an investigation’s project goals, features, scenarios and criteria alongside its authored runs, verdicts and linked acceptance tests. Run outcomes remain evidence for that investigation.",
    nodeTypes: [
      "project",
      "project_goal",
      "prr",
      "feature",
      "scenario",
      "scenario_acceptance_criteria",
      "experiment",
      "experiment_run",
      "acceptance_test",
    ],
    edgeTypes: [...planningEdges, ...investigationEdges, ...acceptanceTestEdges],
  },
];

/** Resolve actual native ownership instead of guessing from namespaced ID strings. */
function localType(
  type: TypeOrigin & { id: string },
  profile: Pick<Profile, "id" | "version">,
): string | undefined {
  if (type.systemId !== undefined)
    return type.systemId === "structree" && type.sourceKind === "dot-local"
      ? (type.localTypeId ?? type.id)
      : undefined;
  return profile.id === "structree" && profile.version.startsWith("2.")
    ? (type.localTypeId ?? type.id)
    : undefined;
}

/** Live catalogs may omit types or relations; no preset advertises unavailable endpoints. */
export function structreeViewTypes(
  profile: Pick<Profile, "id" | "version" | "nodeTypes" | "edgeTypes">,
): ViewType[] {
  const nodes = new Map(
    profile.nodeTypes.flatMap((type) => {
      const local = localType(type, profile);
      return local ? [[local, type.id] as const] : [];
    }),
  );
  const edges = new Map(
    profile.edgeTypes.flatMap((type) => {
      const local = localType(type, profile);
      return local ? [[local, type] as const] : [];
    }),
  );
  return structreeViewPresets.flatMap((preset) => {
    if (!preset.anchorTypes.some((type) => nodes.has(type))) return [];
    const nodeTypes = preset.nodeTypes.flatMap((type) => {
        const id = nodes.get(type);
        return id === undefined ? [] : [id];
      }),
      allowed = new Set(nodeTypes);
    const edgeTypes = preset.edgeTypes.flatMap((id) => {
      const edge = edges.get(id);
      return edge &&
        [...edge.sources, ...edge.targets].every((type) => allowed.has(type)) &&
        (!edge.connections ||
          edge.connections.every((pair) => allowed.has(pair.source) && allowed.has(pair.target)))
        ? [edge.id]
        : [];
    });
    return [
      {
        id: preset.id,
        label: preset.label,
        description: preset.description,
        group: "Structree",
        nodeTypes,
        edgeTypes,
      },
    ];
  });
}

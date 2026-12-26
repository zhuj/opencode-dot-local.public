import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition, ObjectFacade, RelationDescriptor } from "../../lib/types.ts";
import type { ObjectFieldsDefinition } from "../../object-fields/types.ts";
import { taskQueueDefinition, workItemDefinition } from "../progress/registry.ts";
import { structreeDefinitions } from "../structree/registry.ts";
import {
  SafeArtSchema,
  SafeAssignmentSchema,
  SafeCapabilitySchema,
  SafeIterationSchema,
  SafeObjectiveSchema,
  SafeObservationSchema,
  SafePiSchema,
  SafePortfolioSchema,
  SafeRiskSchema,
  SafeTeamSchema,
  SafeValueStreamSchema,
} from "./schemas.ts";

const relation = (
  path: string,
  targetType: string,
  kind: RelationDescriptor["kind"],
  cardinality: RelationDescriptor["cardinality"] = "one",
): RelationDescriptor => Object.freeze({ path, targetType, kind, cardinality });

function definition<Name extends string, S extends ObjectDefinition["schema"]>(
  name: Name,
  directory: string,
  schema: S,
  description: string,
  relations: readonly RelationDescriptor[],
) {
  return Object.freeze({
    name,
    directory,
    schema,
    description,
    fieldsProfile: "common" as const,
    relations: Object.freeze(relations),
  });
}

const safeObservationDefinition = definition(
  "safe_observation",
  "safe-observations",
  SafeObservationSchema,
  "Dated outcome measurement with authored evidence and a snapshot of the planned target.",
  [
    relation("objective", "safe_objective", "owns"),
    relation("followUpWorkItems", "work_item", "relates", "many"),
  ],
);

export const safeDefinitions = Object.freeze([
  definition(
    "safe_portfolio",
    "safe-portfolios",
    SafePortfolioSchema,
    "SAFe portfolio grouping canonical projects.",
    [relation("projects", "project", "relates", "many")],
  ),
  definition(
    "safe_value_stream",
    "safe-value-streams",
    SafeValueStreamSchema,
    "Operational or development value stream within a portfolio.",
    [relation("portfolio", "safe_portfolio", "owns")],
  ),
  definition(
    "safe_art",
    "safe-arts",
    SafeArtSchema,
    "Agile Release Train within a development value stream, scoped to an existing project.",
    [relation("valueStream", "safe_value_stream", "owns"), relation("project", "project", "owns")],
  ),
  definition(
    "safe_team",
    "safe-teams",
    SafeTeamSchema,
    "Agile team on an ART and its optional canonical task queues.",
    [relation("art", "safe_art", "owns"), relation("queues", "task_queue", "relates", "many")],
  ),
  definition(
    "safe_pi",
    "safe-pis",
    SafePiSchema,
    "Dated planning interval for an ART, with Core SAFe, AI-Native SAFe or hybrid planning.",
    [relation("art", "safe_art", "owns")],
  ),
  definition(
    "safe_iteration",
    "safe-iterations",
    SafeIterationSchema,
    "Dated iteration within a planning interval.",
    [relation("pi", "safe_pi", "owns")],
  ),
  definition(
    "safe_objective",
    "safe-objectives",
    SafeObjectiveSchema,
    "PI objective, measurable outcome or key result referencing existing goals, work and evidence sources.",
    [
      relation("pi", "safe_pi", "owns"),
      relation("portfolio", "safe_portfolio", "owns"),
      relation("art", "safe_art", "owns"),
      relation("team", "safe_team", "owns"),
      relation("parent", "safe_objective", "contains"),
      relation("goals", "project_goal", "justifies", "many"),
      relation("features", "feature", "relates", "many"),
      relation("workItems", "work_item", "relates", "many"),
      relation("decisions", "adr", "relates", "many"),
      relation("unitTests", "unit_test", "relates", "many"),
      relation("scenarioTests", "scenario_test", "relates", "many"),
      relation("acceptanceTests", "acceptance_test", "relates", "many"),
    ],
  ),
  safeObservationDefinition,
  definition(
    "safe_risk",
    "safe-risks",
    SafeRiskSchema,
    "Authored PI risk with ROAM disposition and references to decisions or mitigation work.",
    [
      relation("pi", "safe_pi", "owns"),
      relation("team", "safe_team", "owns"),
      relation("decisions", "adr", "relates", "many"),
      relation("mitigationWorkItems", "work_item", "relates", "many"),
    ],
  ),
  definition(
    "safe_assignment",
    "safe-assignments",
    SafeAssignmentSchema,
    "Planning placement and optional WSJF estimates for one canonical feature or work item.",
    [
      relation("pi", "safe_pi", "owns"),
      relation("team", "safe_team", "owns"),
      relation("iteration", "safe_iteration", "owns"),
      relation("feature", "feature", "relates"),
      relation("workItem", "work_item", "relates"),
      relation("objectives", "safe_objective", "relates", "many"),
    ],
  ),
  definition(
    "safe_capability",
    "safe-capabilities",
    SafeCapabilitySchema,
    "Value stream-level capability grouping existing features and project goals.",
    [
      relation("valueStream", "safe_value_stream", "owns"),
      relation("features", "feature", "relates", "many"),
      relation("goals", "project_goal", "justifies", "many"),
    ],
  ),
] satisfies readonly ObjectFieldsDefinition<"common">[]);

const structreeTypes = new Set([
  "project",
  "project_goal",
  "feature",
  "adr",
  "unit_test",
  "scenario_test",
  "acceptance_test",
]);
const dependencies = [
  ...structreeDefinitions.filter((entry) => structreeTypes.has(entry.name)),
  workItemDefinition,
  taskQueueDefinition,
];

export type SafeType = (typeof safeDefinitions)[number]["name"];
export const safeSourceDefinitions = Object.freeze([...dependencies, ...safeDefinitions]);
export const createSafeRegistry = (): ObjectRegistry =>
  new ObjectRegistry([
    ...structreeDefinitions,
    workItemDefinition,
    taskQueueDefinition,
    ...safeDefinitions,
  ]);

function hasDefinition(
  definitions: readonly ObjectDefinition[],
  expected: ObjectDefinition,
): boolean {
  return definitions.some(
    (actual) =>
      actual.name === expected.name &&
      actual.schema === expected.schema &&
      (actual.relations?.length ?? 0) === (expected.relations?.length ?? 0) &&
      (expected.relations ?? []).every((relation) =>
        actual.relations?.some(
          (entry) =>
            entry.path === relation.path &&
            entry.kind === relation.kind &&
            entry.cardinality === relation.cardinality &&
            entry.targetType === relation.targetType,
        ),
      ),
  );
}

export function isSafeAvailable(facade: Pick<ObjectFacade, "definitions">): boolean {
  return safeSourceDefinitions.every((entry) => hasDefinition(facade.definitions, entry));
}

export function isSafeObservationDefinition(definition: ObjectDefinition): boolean {
  return hasDefinition([definition], safeObservationDefinition);
}

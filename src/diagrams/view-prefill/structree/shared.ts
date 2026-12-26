import type { DocumentationLink } from "../../contracts.js";
import type { PrefillParameter, PrefillRule, PrefillStage } from "../contracts.js";
import { anchor, depth } from "../parameters.js";

export const nativeTypes = [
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
export const sourceLinks: readonly DocumentationLink[] = [
  {
    label: "Structree native relationship registry",
    url: "https://github.com/zhuj/opencode-dot-local/blob/main/src/subsystems/structree/registry.ts",
  },
  {
    label: "Structree traceability semantics",
    url: "https://github.com/zhuj/opencode-dot-local/blob/main/src/subsystems/structree/traceability.ts",
  },
];
export const nativeAnchor = (
  id: string,
  label: string,
  nodeTypes: readonly string[],
): PrefillParameter => ({ ...anchor(id, label, nodeTypes, "structree"), sourceKind: "dot-local" });
export const traceDepth: PrefillParameter = {
  ...depth,
  default: 6,
  description:
    "Maximum hops through the declared traceability or dependency chain. Direct context is added separately and never becomes another recursive frontier.",
};

/** Native fields point from the record holding the reference toward the referenced object. */
export function out(source: string, field: string, target: string, when?: string): PrefillRule {
  return {
    edges: [`rel-${source}-${field.replaceAll(".", "-")}`],
    direction: "out",
    from: [source],
    to: [target],
    ...(when ? { when } : {}),
  };
}
export function incoming(
  source: string,
  field: string,
  target: string,
  when?: string,
): PrefillRule {
  return { ...out(source, field, target, when), direction: "in", from: [target], to: [source] };
}

export const ownershipRules: readonly PrefillRule[] = [
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "experiment",
].map((type) => out(type, "project", "project"));
export const ownedRules: readonly PrefillRule[] = [
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "experiment",
].map((type) =>
  incoming(type, "project", "project", type === "experiment" ? "includeExperiments" : undefined),
);
export const purposeRules: readonly PrefillRule[] = [
  out("prr", "commitment.goals", "project_goal"),
  out("feature", "commitment.goals", "project_goal"),
  out("feature", "commitment.requirements", "prr"),
  out("scenario", "commitment.features", "feature"),
  out("scenario", "commitment.requirements", "prr"),
  out("scenario_acceptance_criteria", "scenario", "scenario"),
  out("scenario_acceptance_criteria", "requirements", "prr"),
  out("adr", "commitment.scenarios", "scenario"),
  out("adr", "commitment.requirements", "prr"),
  out("contract", "commitsTo", "adr"),
  out("interface", "commitsTo", "adr"),
  out("interface", "usedBy", "contract"),
  out("entity", "commitsTo", "adr"),
  out("entity", "usedBy", "contract"),
  out("entity", "usedIn", "interface"),
  out("unit_test", "commitsTo", "entity"),
  out("unit_test", "relatesTo", "scenario_test"),
  out("scenario_test", "commitsTo", "interface"),
  out("scenario_test", "relatesTo", "acceptance_test"),
  out("acceptance_test", "commitsTo", "scenario_acceptance_criteria"),
];
export const verificationRules: readonly PrefillRule[] = [
  incoming("acceptance_test", "commitsTo", "scenario_acceptance_criteria", "includeTests"),
  incoming("scenario_test", "commitsTo", "interface", "includeTests"),
  incoming("unit_test", "commitsTo", "entity", "includeTests"),
  incoming("scenario_test", "relatesTo", "acceptance_test", "includeTests"),
  incoming("unit_test", "relatesTo", "scenario_test", "includeTests"),
];
export const implementationRules: readonly PrefillRule[] = [
  incoming("contract", "commitsTo", "adr"),
  incoming("interface", "commitsTo", "adr"),
  incoming("entity", "commitsTo", "adr"),
  incoming("interface", "usedBy", "contract"),
  incoming("entity", "usedBy", "contract"),
  incoming("entity", "usedIn", "interface"),
];
export const downstreamRules: readonly PrefillRule[] = [
  incoming("feature", "commitment.goals", "project_goal"),
  incoming("prr", "commitment.goals", "project_goal"),
  incoming("feature", "commitment.requirements", "prr"),
  incoming("scenario", "commitment.features", "feature"),
  incoming("scenario", "commitment.requirements", "prr"),
  incoming("scenario_acceptance_criteria", "scenario", "scenario"),
  incoming("scenario_acceptance_criteria", "requirements", "prr"),
  incoming("adr", "commitment.scenarios", "scenario"),
  incoming("adr", "commitment.requirements", "prr"),
  ...implementationRules,
  ...verificationRules,
];
export const dependencyTypes = [
  "prr",
  "scenario",
  "scenario_acceptance_criteria",
  "adr",
  "contract",
  "interface",
  "entity",
  "unit_test",
  "scenario_test",
  "acceptance_test",
] as const;
export const prerequisiteRules = dependencyTypes.map((type) => out(type, "dependsOn", type));
export const dependentRules = dependencyTypes.map((type) => incoming(type, "dependsOn", type));
export const hierarchyTypes = [
  "project",
  "project_goal",
  "prr",
  "scenario",
  "adr",
  "contract",
  "interface",
  "entity",
  "unit_test",
  "scenario_test",
  "acceptance_test",
] as const;
export const experimentContext: readonly PrefillRule[] = [
  out("experiment", "project", "project"),
  out("experiment", "goals", "project_goal"),
  out("experiment", "features", "feature"),
  out("experiment", "scenarios", "scenario"),
  out("experiment", "scenarioAcceptanceCriteria", "scenario_acceptance_criteria"),
];
export const experimentIncoming: readonly PrefillRule[] = [
  incoming("experiment", "goals", "project_goal", "includeExperiments"),
  incoming("experiment", "features", "feature", "includeExperiments"),
  incoming("experiment", "scenarios", "scenario", "includeExperiments"),
  incoming(
    "experiment",
    "scenarioAcceptanceCriteria",
    "scenario_acceptance_criteria",
    "includeExperiments",
  ),
  incoming("experiment_run", "experiment", "experiment", "includeExperiments"),
];

export function testChain(from: string, prefix = "verification"): PrefillStage[] {
  return [
    {
      id: `${prefix}Acceptance`,
      from,
      when: "includeTests",
      rules: [incoming("acceptance_test", "commitsTo", "scenario_acceptance_criteria")],
    },
    {
      id: `${prefix}Scenario`,
      from: `${prefix}Acceptance`,
      when: "includeTests",
      rules: [incoming("scenario_test", "relatesTo", "acceptance_test")],
    },
    {
      id: `${prefix}Unit`,
      from: `${prefix}Scenario`,
      when: "includeTests",
      rules: [incoming("unit_test", "relatesTo", "scenario_test")],
    },
  ];
}

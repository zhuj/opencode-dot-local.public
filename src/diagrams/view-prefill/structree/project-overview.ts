import type { PrefillRecipe } from "../contracts.js";
import { depth, limits, toggle } from "../parameters.js";
import { incoming, nativeAnchor, out, sourceLinks } from "./shared.js";

export const projectOverview: PrefillRecipe = {
  id: "structree.project-overview",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Project goals, requirements and delivery scope",
  description:
    "Review one native project and its recorded goals, requirements, features and scenarios. Optional child projects and experiments stay bounded; direct commitments do not expand into sibling work.",
  parameters: [
    nativeAnchor("project", "Project", ["project"]),
    {
      ...depth,
      default: 3,
      description: "Maximum child-project levels when child projects are included.",
    },
    toggle(
      "includeSubprojects",
      "Include child projects",
      "Follow recorded incoming project partOf links only.",
      false,
    ),
    toggle(
      "includeScenarios",
      "Include scenarios",
      "Include scenarios explicitly owned by the selected project scope.",
    ),
    toggle(
      "includeCriteria",
      "Include acceptance criteria",
      "Add criteria belonging to included scenarios.",
      false,
    ),
    toggle(
      "includeCommitments",
      "Include direct goal and requirement commitments",
      "Show exact referenced goals, requirement records and features, including explicit cross-project context.",
    ),
    toggle(
      "includeExperiments",
      "Include experiments and runs",
      "Show project-owned investigations and their recorded runs; a run does not establish delivery or acceptance.",
      false,
    ),
    toggle(
      "includeParent",
      "Include parent project",
      "Add the selected project’s direct parent without expanding its other children.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "scope",
      from: "project",
      depth: "depth",
      when: "includeSubprojects",
      rules: [incoming("project", "partOf", "project")],
    },
    {
      id: "owned",
      from: "scope",
      rules: [
        incoming("project_goal", "project", "project"),
        incoming("prr", "project", "project"),
        incoming("feature", "project", "project"),
        incoming("scenario", "project", "project", "includeScenarios"),
        incoming("experiment", "project", "project", "includeExperiments"),
      ],
    },
    {
      id: "criteria",
      from: "owned",
      when: "includeCriteria",
      rules: [incoming("scenario_acceptance_criteria", "scenario", "scenario")],
    },
    {
      id: "commitments",
      from: "criteria",
      when: "includeCommitments",
      rules: [
        out("prr", "commitment.goals", "project_goal"),
        out("feature", "commitment.goals", "project_goal"),
        out("feature", "commitment.requirements", "prr"),
        out("scenario", "commitment.features", "feature"),
        out("scenario", "commitment.requirements", "prr"),
        out("scenario_acceptance_criteria", "requirements", "prr"),
      ],
    },
    {
      id: "runs",
      from: "owned",
      when: "includeExperiments",
      rules: [incoming("experiment_run", "experiment", "experiment")],
    },
    {
      id: "parent",
      from: "project",
      when: "includeParent",
      rules: [out("project", "partOf", "project")],
    },
  ],
  documentation: sourceLinks,
};

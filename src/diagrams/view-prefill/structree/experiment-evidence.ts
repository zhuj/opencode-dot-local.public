import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import { experimentContext, incoming, nativeAnchor, out, sourceLinks } from "./shared.js";

export const experimentEvidence: PrefillRecipe = {
  id: "structree.experiment-evidence",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Experiment runs and investigation context",
  description:
    "Select one investigation or the experiments explicitly owned by a project. Show recorded runs and referenced goals, features, scenarios and criteria. A run’s authored verdict is limited to that run and procedure, not delivery acceptance.",
  parameters: [
    nativeAnchor("scope", "Project or experiment", ["project", "experiment"]),
    {
      id: "coverageMode",
      label: "Question",
      kind: "enum",
      default: "all",
      description:
        "No recorded run means no experiment_run reference in the loaded model. It does not assert that no external experiment happened. A project remains context when no gaps match.",
      options: [
        { value: "all", label: "Show experiments and runs" },
        { value: "withoutRuns", label: "Experiments with no recorded run" },
      ],
    },
    toggle(
      "includeRuns",
      "Include recorded runs",
      "Show all directly recorded runs, without choosing a latest result or aggregating verdicts.",
    ),
    toggle(
      "includeContext",
      "Include direct investigation context",
      "Add explicit project, goal, feature, scenario and criterion references without expanding sibling investigations.",
    ),
    toggle(
      "includeRequirements",
      "Include direct requirements context",
      "Add requirement records directly referenced by the included features, scenarios or criteria.",
    ),
    toggle(
      "includeAcceptanceTests",
      "Include criterion test specifications",
      "Add acceptance tests explicitly linked to included criteria; a link is not execution evidence.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "experiments",
      from: "scope",
      rules: [incoming("experiment", "project", "project")],
      missingLinks: {
        parameter: "coverageMode",
        cases: [
          {
            value: "withoutRuns",
            nodeTypes: ["experiment"],
            rules: [incoming("experiment_run", "experiment", "experiment")],
          },
        ],
      },
    },
    {
      id: "runs",
      from: "experiments",
      when: "includeRuns",
      rules: [incoming("experiment_run", "experiment", "experiment")],
    },
    { id: "context", from: "experiments", when: "includeContext", rules: experimentContext },
    {
      id: "requirements",
      from: "context",
      when: "includeRequirements",
      rules: [
        out("feature", "commitment.requirements", "prr"),
        out("scenario", "commitment.requirements", "prr"),
        out("scenario_acceptance_criteria", "requirements", "prr"),
      ],
    },
    {
      id: "tests",
      from: "context",
      when: "includeAcceptanceTests",
      rules: [incoming("acceptance_test", "commitsTo", "scenario_acceptance_criteria")],
    },
  ],
  documentation: sourceLinks,
};

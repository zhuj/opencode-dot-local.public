import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import {
  experimentIncoming,
  incoming,
  nativeAnchor,
  out,
  sourceLinks,
  testChain,
  traceDepth,
} from "./shared.js";

export const scenarioVerification: PrefillRecipe = {
  id: "structree.scenario-verification",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Scenario criteria and verification records",
  description:
    "Follow scenario → acceptance criteria ← acceptance test ← related scenario test ← related unit test. These are authored traceability records, not executed results. Optional experiments stay within the selected scenario or criterion context.",
  parameters: [
    nativeAnchor("scenario", "Scenario", ["scenario"]),
    traceDepth,
    {
      id: "coverageMode",
      label: "Question",
      kind: "enum",
      default: "all",
      description:
        "A criterion with no recorded acceptance-test link is a model gap, not a failed scenario. The scenario remains context when the gap set is empty.",
      options: [
        { value: "all", label: "Show criteria and verification records" },
        { value: "withoutAcceptanceTests", label: "Criteria with no acceptance-test record" },
      ],
    },
    toggle(
      "includeChildren",
      "Include child scenarios",
      "Follow only incoming scenario partOf links, within the depth limit.",
      false,
    ),
    toggle(
      "includeTests",
      "Include linked test specifications",
      "Show acceptance tests and their recorded related scenario/unit tests.",
    ),
    toggle(
      "includePurpose",
      "Include direct feature and requirement commitments",
      "Show purpose and owning project without expanding other scenarios that share them.",
    ),
    toggle(
      "includeImplementation",
      "Include directly tested implementation",
      "Add entity/interface targets of the selected unit/scenario tests.",
      false,
    ),
    toggle(
      "includeExperiments",
      "Include related experiments and runs",
      "Add experiments directly referencing the selected scenarios or criteria and their recorded runs.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "scenarios",
      from: "scenario",
      depth: "depth",
      when: "includeChildren",
      rules: [incoming("scenario", "partOf", "scenario")],
    },
    {
      id: "criteria",
      from: "scenarios",
      rules: [incoming("scenario_acceptance_criteria", "scenario", "scenario")],
      missingLinks: {
        parameter: "coverageMode",
        cases: [
          {
            value: "withoutAcceptanceTests",
            nodeTypes: ["scenario_acceptance_criteria"],
            rules: [incoming("acceptance_test", "commitsTo", "scenario_acceptance_criteria")],
          },
        ],
      },
    },
    ...testChain("criteria"),
    {
      id: "implementation",
      from: "verificationUnit",
      when: "includeImplementation",
      rules: [
        out("unit_test", "commitsTo", "entity"),
        out("scenario_test", "commitsTo", "interface"),
      ],
    },
    {
      id: "purpose",
      from: "scenarios",
      when: "includePurpose",
      rules: [
        out("scenario", "commitment.features", "feature"),
        out("scenario", "commitment.requirements", "prr"),
        out("scenario", "project", "project"),
      ],
    },
    { id: "experiments", from: "criteria", when: "includeExperiments", rules: experimentIncoming },
    {
      id: "runs",
      from: "experiments",
      when: "includeExperiments",
      rules: [incoming("experiment_run", "experiment", "experiment")],
    },
  ],
  documentation: sourceLinks,
};

import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import { downstreamRules, incoming, nativeAnchor, out, sourceLinks, traceDepth } from "./shared.js";

export const requirementsCoverage: PrefillRecipe = {
  id: "structree.requirements-coverage",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Requirements traceability and recorded-link gaps",
  description:
    "Review whole PRR records owned by a project, or start with one PRR. Compare exact recorded feature, scenario or criterion links. Missing links describe the loaded model, not unimplemented requirements, failed tests, or external evidence.",
  parameters: [
    nativeAnchor("scope", "Project or requirements record", ["project", "prr"]),
    traceDepth,
    {
      id: "coverageMode",
      label: "Question",
      kind: "enum",
      default: "all",
      description:
        "Each gap choice checks one specific relationship across the full loaded model before display filters. A project stays as context even when no matching gaps remain.",
      options: [
        { value: "all", label: "Show requirements traceability" },
        { value: "withoutFeatures", label: "No recorded feature commitment" },
        { value: "withoutScenarios", label: "No recorded scenario commitment" },
        { value: "withoutCriteria", label: "No recorded criterion link" },
      ],
    },
    toggle(
      "includeChildren",
      "Include child requirements records",
      "Follow incoming PRR partOf links within the depth limit.",
    ),
    toggle(
      "includeTests",
      "Include test specifications",
      "Include recorded test traceability; neither a link nor PRR acceptance establishes a passing test.",
    ),
    toggle(
      "includePurpose",
      "Include goals and owning project",
      "Add each selected PRR’s direct goal and project references without expanding sibling requirements.",
    ),
    toggle(
      "includeDependencies",
      "Include direct requirement prerequisites",
      "Add one hop of outgoing PRR dependsOn links.",
      false,
    ),
    toggle(
      "includeHistory",
      "Include superseded requirements",
      "Show explicitly superseded prior PRRs as history, without treating them as dependencies.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "requirements",
      from: "scope",
      depth: "depth",
      rules: [
        incoming("prr", "project", "project"),
        incoming("prr", "partOf", "prr", "includeChildren"),
      ],
      missingLinks: {
        parameter: "coverageMode",
        cases: [
          {
            value: "withoutFeatures",
            nodeTypes: ["prr"],
            rules: [incoming("feature", "commitment.requirements", "prr")],
          },
          {
            value: "withoutScenarios",
            nodeTypes: ["prr"],
            rules: [incoming("scenario", "commitment.requirements", "prr")],
          },
          {
            value: "withoutCriteria",
            nodeTypes: ["prr"],
            rules: [incoming("scenario_acceptance_criteria", "requirements", "prr")],
          },
        ],
      },
    },
    { id: "trace", from: "requirements", depth: "depth", rules: downstreamRules },
    {
      id: "purpose",
      from: "requirements",
      when: "includePurpose",
      rules: [out("prr", "commitment.goals", "project_goal"), out("prr", "project", "project")],
    },
    {
      id: "prerequisites",
      from: "requirements",
      when: "includeDependencies",
      rules: [out("prr", "dependsOn", "prr")],
    },
    {
      id: "history",
      from: "requirements",
      when: "includeHistory",
      rules: [out("prr", "supersedes", "prr")],
    },
  ],
  documentation: sourceLinks,
};

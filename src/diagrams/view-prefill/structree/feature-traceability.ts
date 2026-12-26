import type { PrefillRecipe } from "../contracts.js";
import { limits, toggle } from "../parameters.js";
import {
  downstreamRules,
  incoming,
  nativeAnchor,
  out,
  prerequisiteRules,
  sourceLinks,
  traceDepth,
} from "./shared.js";

export const featureTraceability: PrefillRecipe = {
  id: "structree.feature-traceability",
  version: 1,
  systemId: "structree",
  sourceKind: "dot-local",
  label: "Feature implementation and verification trace",
  description:
    "Trace a native feature through recorded scenarios, criteria, decisions, implementation and test specifications. Shared goals and requirement context never pull in sibling features. Test links are not execution results.",
  parameters: [
    nativeAnchor("feature", "Feature", ["feature"]),
    traceDepth,
    {
      id: "coverageMode",
      label: "Question",
      kind: "enum",
      default: "all",
      description:
        "The missing-scenario choice checks the full loaded model. A feature with a recorded scenario returns no gap; it does not assess implementation.",
      options: [
        { value: "all", label: "Show feature traceability" },
        { value: "withoutScenarios", label: "Only if no scenario link is recorded" },
      ],
    },
    toggle(
      "includeTests",
      "Include test specifications",
      "Follow recorded acceptance, scenario and unit-test links; do not infer pass/fail.",
    ),
    toggle(
      "includePurpose",
      "Include direct goals and requirements",
      "Add the feature’s direct commitments without expanding other records that share them.",
    ),
    toggle(
      "includeProject",
      "Include owning project",
      "Add the explicit project as context without its other features.",
    ),
    toggle(
      "includeDependencies",
      "Include direct prerequisites",
      "Add one hop of authored dependency references around the trace.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "focus",
      from: "feature",
      rules: [],
      missingLinks: {
        parameter: "coverageMode",
        cases: [
          {
            value: "withoutScenarios",
            nodeTypes: ["feature"],
            rules: [incoming("scenario", "commitment.features", "feature")],
          },
        ],
      },
    },
    { id: "trace", from: "focus", depth: "depth", rules: downstreamRules },
    {
      id: "purpose",
      from: "focus",
      when: "includePurpose",
      rules: [
        out("feature", "commitment.goals", "project_goal"),
        out("feature", "commitment.requirements", "prr"),
      ],
    },
    {
      id: "projectContext",
      from: "focus",
      when: "includeProject",
      rules: [out("feature", "project", "project")],
    },
    { id: "prerequisites", from: "trace", when: "includeDependencies", rules: prerequisiteRules },
  ],
  documentation: sourceLinks,
};

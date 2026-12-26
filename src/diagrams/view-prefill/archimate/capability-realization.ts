import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { archimateSources, performerStages, performers } from "./shared.js";

export const capabilityRealization: PrefillRecipe = {
  id: "archimate.capability-realization",
  version: 1,
  systemId: "archimate4",
  label: "Capability realization and resources",
  description:
    "A capability and its decomposition, realizing behavior/services, assigned resources and their concrete realizers, plus optional outcome traceability.",
  parameters: [
    anchor("capability", "Capability", ["capability"], "archimate4"),
    depth,
    toggle(
      "includePerformers",
      "Include performers and roles",
      "Trace roles assigned to realizing behavior and their active structure.",
    ),
    toggle(
      "includeResources",
      "Include assigned resources",
      "Show resources assigned to capabilities and their explicit concrete realizers.",
    ),
    toggle(
      "includeOutcomes",
      "Include course of action and outcomes",
      "Follow explicit realization through a course of action to outcomes.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "capabilities",
      from: "capability",
      depth: "depth",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "out",
          from: ["capability"],
          to: ["capability"],
        },
      ],
    },
    {
      id: "behavior",
      from: "capabilities",
      rules: [
        {
          edges: ["realization"],
          direction: "in",
          from: ["capability"],
          to: ["function", "process", "service"],
        },
      ],
    },
    ...performerStages("behavior"),
    {
      id: "resources",
      from: "capabilities",
      when: "includeResources",
      rules: [{ edges: ["assignment"], direction: "in", from: ["capability"], to: ["resource"] }],
    },
    {
      id: "resourceRealizers",
      from: "resources",
      when: "includeResources",
      rules: [
        {
          edges: ["realization"],
          direction: "in",
          from: ["resource"],
          to: [...performers, "role"],
        },
      ],
    },
    {
      id: "courses",
      from: "capabilities",
      when: "includeOutcomes",
      rules: [
        { edges: ["realization"], direction: "out", from: ["capability"], to: ["courseOfAction"] },
      ],
    },
    {
      id: "outcomes",
      from: "courses",
      when: "includeOutcomes",
      rules: [
        { edges: ["realization"], direction: "out", from: ["courseOfAction"], to: ["outcome"] },
      ],
    },
  ],
  documentation: archimateSources,
};

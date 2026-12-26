import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { archimateSources, behavior, information, performerStages, performers } from "./shared.js";

export const serviceRealization: PrefillRecipe = {
  id: "archimate.service-realization",
  version: 1,
  systemId: "archimate4",
  label: "Service realization and consumers",
  description:
    "A service, its realizing behavior and decomposition, roles and performers, interfaces and direct consumers. Cross-domain results are limited by the chosen view type.",
  parameters: [
    anchor("service", "Service", ["service"], "archimate4"),
    depth,
    toggle(
      "includePerformers",
      "Include performers and roles",
      "Trace realizing behavior through roles to its active structure.",
    ),
    toggle(
      "includeInformation",
      "Include accessed information",
      "Include information accessed by the service or its realizing behavior.",
    ),
    toggle(
      "includeConsumers",
      "Include direct consumers",
      "Follow serving from this service to its direct consumers.",
    ),
    toggle(
      "includeInterfaces",
      "Include service interfaces",
      "Show interfaces explicitly assigned to this service.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "realizers",
      from: "service",
      rules: [
        { edges: ["realization"], direction: "in", from: ["service"], to: ["process", "function"] },
      ],
    },
    {
      id: "behavior",
      from: "realizers",
      depth: "depth",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "out",
          from: ["process", "function"],
          to: ["process", "function"],
        },
      ],
    },
    ...performerStages("behavior"),
    {
      id: "information",
      from: "behavior",
      when: "includeInformation",
      rules: [
        { edges: ["access"], direction: "out", from: [...behavior, "service"], to: information },
      ],
    },
    {
      id: "consumers",
      from: "service",
      when: "includeConsumers",
      rules: [
        {
          edges: ["serving"],
          direction: "out",
          from: ["service"],
          to: [...performers, "role", ...behavior],
        },
      ],
    },
    {
      id: "interfaces",
      from: "service",
      when: "includeInterfaces",
      rules: [
        {
          edges: ["assignment"],
          direction: "in",
          from: ["service"],
          to: ["businessInterface", "applicationInterface", "technologyInterface"],
        },
      ],
    },
  ],
  documentation: archimateSources,
};

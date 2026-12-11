import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { archimateSources, behavior } from "./shared.js";

export const organization: PrefillRecipe = {
  id: "archimate.organization",
  version: 1,
  systemId: "archimate4",
  label: "Business organization and responsibilities",
  description:
    "Start with an actor or collaboration, follow recorded organizational decomposition, then add roles and their behavior. Shared roles do not pull in other organizations.",
  parameters: [
    anchor(
      "organization",
      "Business actor or collaboration",
      ["businessActor", "collaboration"],
      "archimate4",
    ),
    depth,
    toggle(
      "includeRoles",
      "Include assigned roles",
      "Follow actor or collaboration assignments to roles.",
    ),
    toggle(
      "includeBehavior",
      "Include responsibilities",
      "Show behavior assigned to those roles; requires roles to be included.",
    ),
    toggle(
      "includeInformation",
      "Include owned business information",
      "Show business objects assigned to actors.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "organization",
      from: "organization",
      depth: "depth",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "out",
          from: ["businessActor", "collaboration"],
          to: ["businessActor", "collaboration", "businessInterface"],
        },
      ],
    },
    {
      id: "roles",
      from: "organization",
      when: "includeRoles",
      rules: [
        {
          edges: ["assignment"],
          direction: "out",
          from: ["businessActor", "collaboration"],
          to: ["role"],
        },
      ],
    },
    {
      id: "behavior",
      from: "roles",
      when: "includeBehavior",
      rules: [{ edges: ["assignment"], direction: "out", from: ["role"], to: behavior }],
    },
    {
      id: "information",
      from: "organization",
      when: "includeInformation",
      rules: [
        {
          edges: ["assignment"],
          direction: "out",
          from: ["businessActor"],
          to: ["businessObject"],
        },
      ],
    },
  ],
  documentation: archimateSources,
};

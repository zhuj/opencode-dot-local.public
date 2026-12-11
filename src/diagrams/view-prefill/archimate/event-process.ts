import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { archimateSources, behavior, information, performerStages, spine } from "./shared.js";

export const eventProcess: PrefillRecipe = {
  id: "archimate.event-process",
  version: 1,
  systemId: "archimate4",
  label: "Process chain from an event",
  description:
    "Follow outgoing triggering from an existing event, process or function, then add performers, information and services around that chain. Context never expands into unrelated processes.",
  parameters: [
    anchor("start", "Starting event or process", behavior, "archimate4"),
    depth,
    toggle(
      "includeFlows",
      "Follow flow relationships too",
      "Follow existing Flow links as well as Triggering; neither is inferred.",
      false,
    ),
    toggle(
      "includePerformers",
      "Include performers and roles",
      "Follow incoming role assignments and the structures assigned to those roles.",
    ),
    toggle(
      "includeInformation",
      "Include accessed information",
      "Include information directly accessed by behavior in the chain.",
    ),
    toggle(
      "includeServices",
      "Include realized services",
      "Include services directly realized by behavior in the chain.",
    ),
    toggle(
      "includeSupport",
      "Include supporting services",
      "Include services explicitly serving behavior; do not expand their other consumers.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "spine",
      from: "start",
      depth: "depth",
      rules: [
        { edges: ["triggering"], direction: "out", from: spine, to: spine },
        { edges: ["flow"], direction: "out", from: spine, to: spine, when: "includeFlows" },
      ],
    },
    ...performerStages("spine"),
    {
      id: "information",
      from: "spine",
      when: "includeInformation",
      rules: [{ edges: ["access"], direction: "out", from: behavior, to: information }],
    },
    {
      id: "services",
      from: "spine",
      when: "includeServices",
      rules: [
        {
          edges: ["realization"],
          direction: "out",
          from: ["process", "function"],
          to: ["service"],
        },
      ],
    },
    {
      id: "support",
      from: "spine",
      when: "includeSupport",
      rules: [{ edges: ["serving"], direction: "in", from: behavior, to: ["service"] }],
    },
  ],
  documentation: archimateSources,
};

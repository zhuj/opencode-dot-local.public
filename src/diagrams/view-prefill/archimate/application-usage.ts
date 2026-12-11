import type { PrefillRecipe } from "../contracts.js";
import { anchor, limits, toggle } from "../parameters.js";
import { archimateSources, information } from "./shared.js";

export const applicationUsage: PrefillRecipe = {
  id: "archimate.application-usage",
  version: 1,
  systemId: "archimate4",
  label: "Application support for a business process",
  description:
    "Trace a process or function to its serving services, realizing behavior, application roles and components. Does not expand the services’ other consumers.",
  parameters: [
    anchor("process", "Supported process or function", ["process", "function"], "archimate4"),
    toggle(
      "includeInformation",
      "Include accessed information",
      "Include information accessed by the selected process, services and realizing behavior.",
    ),
    toggle(
      "includeInterfaces",
      "Include application interfaces",
      "Show interfaces assigned to the supporting services.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "services",
      from: "process",
      rules: [{ edges: ["serving"], direction: "in", to: ["service"] }],
    },
    {
      id: "realizers",
      from: "services",
      rules: [
        { edges: ["realization"], direction: "in", from: ["service"], to: ["function", "process"] },
      ],
    },
    {
      id: "roles",
      from: "realizers",
      rules: [
        { edges: ["assignment"], direction: "in", from: ["function", "process"], to: ["role"] },
      ],
    },
    {
      id: "applications",
      from: "roles",
      rules: [
        { edges: ["assignment"], direction: "in", from: ["role"], to: ["applicationComponent"] },
      ],
    },
    {
      id: "information",
      from: "realizers",
      when: "includeInformation",
      rules: [{ edges: ["access"], direction: "out", to: information }],
    },
    {
      id: "interfaces",
      from: "services",
      when: "includeInterfaces",
      rules: [
        { edges: ["assignment"], direction: "in", from: ["service"], to: ["applicationInterface"] },
      ],
    },
  ],
  documentation: archimateSources,
};

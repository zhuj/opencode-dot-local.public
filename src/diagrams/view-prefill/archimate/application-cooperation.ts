import type { PrefillRecipe } from "../contracts.js";
import { anchor, limits, toggle } from "../parameters.js";
import { archimateSources } from "./shared.js";

export const applicationCooperation: PrefillRecipe = {
  id: "archimate.application-cooperation",
  version: 1,
  systemId: "archimate4",
  label: "Application services and cooperation",
  description:
    "Show an application’s assigned roles, behavior and exposed services, plus direct service providers and consumers. Peer applications’ unrelated work is excluded.",
  parameters: [
    anchor("application", "Application component", ["applicationComponent"], "archimate4"),
    toggle(
      "includeProviders",
      "Include service providers",
      "Trace services serving the chosen component back through behavior and roles to providers.",
    ),
    toggle(
      "includeConsumers",
      "Include service consumers",
      "Show direct consumers of services realized by this component’s behavior.",
    ),
    toggle(
      "includeInformation",
      "Include application data",
      "Show directly owned or accessed data objects.",
    ),
    ...limits,
  ],
  stages: [
    {
      id: "roles",
      from: "application",
      rules: [
        { edges: ["assignment"], direction: "out", from: ["applicationComponent"], to: ["role"] },
      ],
    },
    {
      id: "behavior",
      from: "roles",
      rules: [
        { edges: ["assignment"], direction: "out", from: ["role"], to: ["function", "process"] },
      ],
    },
    {
      id: "services",
      from: "behavior",
      rules: [
        {
          edges: ["realization"],
          direction: "out",
          from: ["function", "process"],
          to: ["service"],
        },
      ],
    },
    {
      id: "consumers",
      from: "services",
      when: "includeConsumers",
      rules: [
        {
          edges: ["serving"],
          direction: "out",
          from: ["service"],
          to: ["applicationComponent", "role", "process", "function"],
        },
      ],
    },
    {
      id: "providerServices",
      from: "application",
      when: "includeProviders",
      rules: [{ edges: ["serving"], direction: "in", to: ["service"] }],
    },
    {
      id: "providerBehavior",
      from: "providerServices",
      when: "includeProviders",
      rules: [
        { edges: ["realization"], direction: "in", from: ["service"], to: ["process", "function"] },
      ],
    },
    {
      id: "providerRoles",
      from: "providerBehavior",
      when: "includeProviders",
      rules: [
        { edges: ["assignment"], direction: "in", from: ["process", "function"], to: ["role"] },
      ],
    },
    {
      id: "providers",
      from: "providerRoles",
      when: "includeProviders",
      rules: [
        { edges: ["assignment"], direction: "in", from: ["role"], to: ["applicationComponent"] },
      ],
    },
    {
      id: "information",
      from: "behavior",
      when: "includeInformation",
      rules: [
        { edges: ["access"], direction: "out", from: ["function", "process"], to: ["dataObject"] },
        {
          edges: ["assignment"],
          direction: "out",
          from: ["applicationComponent"],
          to: ["dataObject"],
        },
      ],
    },
  ],
  documentation: archimateSources,
};

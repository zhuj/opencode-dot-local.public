import type { PrefillRecipe } from "../contracts.js";
import { anchor, depth, limits, toggle } from "../parameters.js";
import { archimateSources } from "./shared.js";

export const technologyDeployment: PrefillRecipe = {
  id: "archimate.technology-deployment",
  version: 1,
  systemId: "archimate4",
  label: "Deployment and runtime context",
  description:
    "Find existing artifacts realizing an application and the devices or system software hosting them; alternatively start at a runtime node. Host context does not pull in unrelated deployed applications.",
  parameters: [
    anchor(
      "asset",
      "Application, artifact or runtime node",
      ["applicationComponent", "artifact", "node", "device", "systemSoftware"],
      "archimate4",
    ),
    depth,
    toggle(
      "includeContainers",
      "Include runtime containers",
      "Add directly containing nodes and facilities around the discovered hosts.",
    ),
    toggle(
      "includeNetworks",
      "Include communication context",
      "Add communication networks explicitly aggregating or composing discovered hosts.",
      false,
    ),
    ...limits,
  ],
  stages: [
    {
      id: "runtime",
      from: "asset",
      depth: "depth",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "out",
          from: ["node", "device", "systemSoftware"],
          to: ["node", "device", "systemSoftware"],
        },
      ],
    },
    {
      id: "artifacts",
      from: "runtime",
      rules: [
        {
          edges: ["realization"],
          direction: "in",
          from: ["applicationComponent"],
          to: ["artifact"],
        },
        {
          edges: ["assignment"],
          direction: "out",
          from: ["device", "systemSoftware"],
          to: ["artifact"],
        },
      ],
    },
    {
      id: "hosts",
      from: "artifacts",
      rules: [
        {
          edges: ["assignment"],
          direction: "in",
          from: ["artifact"],
          to: ["device", "systemSoftware"],
        },
        {
          edges: ["realization"],
          direction: "out",
          from: ["artifact"],
          to: ["applicationComponent", "dataObject"],
        },
      ],
    },
    {
      id: "containers",
      from: "hosts",
      when: "includeContainers",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "in",
          from: ["node", "device", "systemSoftware"],
          to: ["node", "device", "systemSoftware", "facility"],
        },
      ],
    },
    {
      id: "networks",
      from: "hosts",
      when: "includeNetworks",
      rules: [
        {
          edges: ["composition", "aggregation"],
          direction: "in",
          from: ["device", "systemSoftware"],
          to: ["communicationNetwork"],
        },
      ],
    },
  ],
  documentation: archimateSources,
};

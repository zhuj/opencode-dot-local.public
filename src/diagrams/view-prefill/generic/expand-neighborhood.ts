import type { PrefillRecipe } from "../contracts.js";
import { limits } from "../parameters.js";

export const expandNeighborhood: PrefillRecipe = {
  id: "any.expand-neighborhood",
  version: 1,
  systemId: "any",
  graph: "neighborhood",
  label: "Expand neighborhood",
  description:
    "Start with the selected existing objects. Follow incoming and outgoing relationships independently for the chosen number of levels. Search only selected compatible node and relationship types; preserve the direction of every recorded link.",
  parameters: [
    {
      id: "seeds",
      kind: "nodes",
      label: "Starting objects",
      description:
        "All selected objects stay in the result. Add or remove existing objects before previewing.",
      nodeTypes: ["*"],
      systemId: "any",
      default: [],
      min: 1,
      max: 500,
    },
    {
      id: "incomingDepth",
      kind: "integer",
      label: "Incoming levels",
      description:
        "Follow links toward their recorded source, starting independently from the selected objects. Zero adds no incoming context.",
      default: 1,
      min: 0,
      max: 12,
    },
    {
      id: "outgoingDepth",
      kind: "integer",
      label: "Outgoing levels",
      description:
        "Follow links toward their recorded target, starting independently from the selected objects. Zero adds no outgoing context.",
      default: 1,
      min: 0,
      max: 12,
    },
    ...limits,
  ],
  stages: [],
  documentation: [],
};

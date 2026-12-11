import type { PrefillRecipe } from "../contracts.js";
import { limits } from "../parameters.js";

export const connectSelected: PrefillRecipe = {
  id: "any.connect-selected",
  version: 1,
  systemId: "any",
  graph: "connect",
  label: "Connect selected objects",
  description:
    "Add existing paths until every selected object is connected. Each step finds a shortest path from the connected group to another selected object, treating links as traversable in either direction while preserving their recorded arrows. The result is deterministic; it is not a claim of globally minimal paths or semantic causality.",
  parameters: [
    {
      id: "seeds",
      kind: "nodes",
      label: "Objects to connect",
      description:
        "Choose existing objects of compatible types. One object is already connected; two or more ask for recorded connecting paths.",
      nodeTypes: ["*"],
      systemId: "any",
      default: [],
      min: 1,
      max: 500,
    },
    {
      id: "maxPathDepth",
      kind: "integer",
      label: "Maximum path length per connection",
      description:
        "Maximum existing relationships from the connected group to the next selected object. If no path is found, the preview explains whether this depth bound or a disconnected graph stopped the search.",
      default: 6,
      min: 1,
      max: 12,
    },
    ...limits,
  ],
  stages: [],
  documentation: [],
};

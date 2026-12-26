import type { NotationVocabulary } from "../base/notation.ts";

/** Topics form a forest of parent-to-child links within a model. */
export const mindmapVocabulary: NotationVocabulary = {
  id: "mindmap",
  version: "1.0.0",
  label: "Mind map",
  description: "Organize topics in a tree or forest.",
  nodeTypes: [{ id: "topic", label: "Topic" }],
  edgeTypes: [
    {
      id: "parent",
      label: "Parent of",
      description: "Connect a parent topic to a child.",
      sources: ["topic"],
      targets: ["topic"],
    },
  ],
  constraints: [{ kind: "forest", edgeTypes: ["parent"] }],
};

import { erVocabulary } from "../../subsystems/er/vocabulary.ts";
import type { NodeShape, Profile } from "../contracts.js";

export * from "../../subsystems/er/vocabulary.ts";

const shapes: Record<string, NodeShape> = {
  "system-boundary": "group",
  "use-case": "ellipse",
  record: "document",
  scalar: "rounded",
  enum: "rounded",
  alias: "rounded",
  collection: "rounded",
  union: "diamond",
  classifier: "rect",
  interaction: "group",
  fragment: "group",
  lifeline: "rect",
  event: "ellipse",
  execution: "rect",
  operand: "group",
  entity: "rect",
  key: "rounded",
  "foreign-key": "rounded",
};
export const erProfile: Profile = {
  ...erVocabulary,
  nodeTypes: erVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    shape: shapes[type.id] ?? "rect",
    color: "#7a572e",
    fill: "#fff7e9",
    group: "Entity and relationship",
    icon: type.id === "actor" ? "person" : type.id === "entity" ? "database" : "layers",
  })),
  edgeTypes: erVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: "#7a572e",
    lineStyle: type.id === "extends" || type.id === "realizes" ? "dashed" : "solid",
    targetMarker: type.id === "generalizes" || type.id === "realizes" ? "triangle" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "diagram",
      label: "Entity relationship diagram",
      group: "Entity and relationship",
      renderer: "er",
      interaction: "compartments",
      nodeTypes: [
        ...erVocabulary.nodeTypes.map((type) => type.id),
        ...(erVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: erVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "keys",
      label: "Keys and references",
      group: "Entity and relationship",
      renderer: "er",
      interaction: "compartments",
      nodeTypes: [
        ...erVocabulary.nodeTypes.map((type) => type.id),
        ...(erVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: erVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

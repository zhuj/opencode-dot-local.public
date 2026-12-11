import { classVocabulary } from "../../subsystems/class/vocabulary.ts";
import type { NodeShape, Profile } from "../contracts.js";

export * from "../../subsystems/class/vocabulary.ts";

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
export const classProfile: Profile = {
  ...classVocabulary,
  nodeTypes: classVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    shape: shapes[type.id] ?? "rect",
    color: "#2e5e91",
    fill: "#edf4fd",
    group: "Class and interface",
    icon: type.id === "actor" ? "person" : type.id === "entity" ? "database" : "layers",
  })),
  edgeTypes: classVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: "#2e5e91",
    lineStyle: type.id === "extends" || type.id === "realizes" ? "dashed" : "solid",
    targetMarker: type.id === "generalizes" || type.id === "realizes" ? "triangle" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "diagram",
      label: "Class diagram",
      group: "Class and interface",
      renderer: "class",
      interaction: "compartments",
      nodeTypes: [
        ...classVocabulary.nodeTypes.map((type) => type.id),
        ...(classVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: classVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "contract",
      label: "Interface contract",
      group: "Class and interface",
      renderer: "class",
      interaction: "compartments",
      nodeTypes: [
        ...classVocabulary.nodeTypes.map((type) => type.id),
        ...(classVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: classVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

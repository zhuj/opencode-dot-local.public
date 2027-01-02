import { dataTypeVocabulary } from "../../subsystems/data-type/vocabulary.ts";
import type { NodeShape, Profile } from "../contracts.js";

export * from "../../subsystems/data-type/vocabulary.ts";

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
export const dataTypeProfile: Profile = {
  ...dataTypeVocabulary,
  nodeTypes: dataTypeVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    shape: shapes[type.id] ?? "rect",
    color: "#65508c",
    fill: "#f4f0fb",
    group: "Shared data type",
    icon: type.id === "actor" ? "person" : type.id === "entity" ? "database" : "layers",
  })),
  edgeTypes: dataTypeVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: "#65508c",
    lineStyle: type.id === "extends" || type.id === "realizes" ? "dashed" : "solid",
    targetMarker: type.id === "generalizes" || type.id === "realizes" ? "triangle" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "schema",
      label: "Type schema",
      group: "Shared data type",
      renderer: "data-type",
      interaction: "compartments",
      nodeTypes: [
        ...dataTypeVocabulary.nodeTypes.map((type) => type.id),
        ...(dataTypeVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: dataTypeVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "dictionary",
      label: "Field dictionary",
      group: "Shared data type",
      renderer: "data-type",
      interaction: "compartments",
      nodeTypes: [
        ...dataTypeVocabulary.nodeTypes.map((type) => type.id),
        ...(dataTypeVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: dataTypeVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

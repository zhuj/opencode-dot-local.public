import { useCaseVocabulary } from "../../subsystems/use-case/vocabulary.ts";
import type { NodeShape, Profile } from "../contracts.js";

export * from "../../subsystems/use-case/vocabulary.ts";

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
export const useCaseProfile: Profile = {
  ...useCaseVocabulary,
  nodeTypes: useCaseVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    shape: shapes[type.id] ?? "rect",
    color: "#286059",
    fill: "#edf8f3",
    group: "Use case",
    icon: type.id === "actor" ? "person" : type.id === "entity" ? "database" : "layers",
  })),
  edgeTypes: useCaseVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: "#286059",
    lineStyle: type.id === "extends" || type.id === "realizes" ? "dashed" : "solid",
    targetMarker: type.id === "generalizes" || type.id === "realizes" ? "triangle" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "actor-map",
      label: "Actor and use-case map",
      group: "Use case",
      renderer: "use-case",
      interaction: "freeform",
      nodeTypes: [
        ...useCaseVocabulary.nodeTypes.map((type) => type.id),
        ...(useCaseVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: useCaseVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "coverage",
      label: "Use-case coverage",
      group: "Use case",
      renderer: "use-case",
      interaction: "freeform",
      nodeTypes: [
        ...useCaseVocabulary.nodeTypes.map((type) => type.id),
        ...(useCaseVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: useCaseVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

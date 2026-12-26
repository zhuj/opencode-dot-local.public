import { sequenceVocabulary } from "../../subsystems/sequence/vocabulary.ts";
import type { NodeShape, Profile } from "../contracts.js";

export * from "../../subsystems/sequence/vocabulary.ts";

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
export const sequenceProfile: Profile = {
  ...sequenceVocabulary,
  nodeTypes: sequenceVocabulary.nodeTypes.map(({ ports: _ports, ...type }) => ({
    ...type,
    shape: shapes[type.id] ?? "rect",
    color: "#475c7c",
    fill: "#f0f5fb",
    group: "Ordered interaction",
    icon: type.id === "actor" ? "person" : type.id === "entity" ? "database" : "layers",
  })),
  edgeTypes: sequenceVocabulary.edgeTypes.map((type) => ({
    ...type,
    color: "#475c7c",
    lineStyle: type.id === "extends" || type.id === "realizes" ? "dashed" : "solid",
    targetMarker: type.id === "generalizes" || type.id === "realizes" ? "triangle" : "open-arrow",
  })),
  viewTypes: [
    {
      id: "interaction",
      label: "Sequence interaction",
      group: "Ordered interaction",
      renderer: "sequence",
      interaction: "ordered",
      nodeTypes: [
        ...sequenceVocabulary.nodeTypes.map((type) => type.id),
        ...(sequenceVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: sequenceVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "ledger",
      label: "Message ledger",
      group: "Ordered interaction",
      renderer: "sequence",
      interaction: "ordered",
      nodeTypes: [
        ...sequenceVocabulary.nodeTypes.map((type) => type.id),
        ...(sequenceVocabulary.nodeReferences ?? []),
      ],
      edgeTypes: sequenceVocabulary.edgeTypes.map((type) => type.id),
    },
  ],
};

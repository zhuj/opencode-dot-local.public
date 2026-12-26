import { universalVocabulary } from "../../subsystems/base/universal.ts";
import type { EdgeType, NodeType, Profile } from "../contracts.js";
import { NODE_FAMILIES } from "../node-style.js";

export { UNIVERSAL_SYSTEM_ID } from "../../subsystems/base/universal.ts";

const viewReference: NodeType = {
  id: "view",
  label: "View reference",
  description:
    "Reference a strict view object by its owning model and view ID, without copying its layout.",
  shape: "document",
  ...NODE_FAMILIES.work,
  icon: "view",
  special: "view",
  properties: {
    viewId: { type: "string", label: "Referenced view", required: true },
    modelId: {
      type: "string",
      label: "Owning model",
      description: "Stable model ID. Historical omission refers to the containing model.",
    },
  },
};
const relationReference: NodeType = {
  id: "relation",
  label: "Relationship object",
  description:
    "A presentation of an existing relationship source. Link or place the relationship; its semantic definition remains in its owning edge source.",
  shape: "hexagon",
  ...NODE_FAMILIES.coordination,
  icon: "link",
  properties: { relationshipId: { type: "string", label: "Relationship source", required: true } },
};
const nodeStyles = {
  concept: { shape: "rounded", ...NODE_FAMILIES.scope, icon: "concept" },
  annotation: { shape: "document", ...NODE_FAMILIES.direction, icon: "note" },
} satisfies Record<string, Pick<NodeType, "shape" | "color" | "fill" | "icon">>;
const edgeStyles = {
  "is-the-same": { color: "#7c6ca4", targetMarker: "none", lineStyle: "dashed" },
  relates: { color: "#64748b", targetMarker: "none" },
  "depends-on": { color: "#64748b", targetMarker: "open-arrow" },
  custom: { color: "#526b9b", targetMarker: "open-arrow" },
  annotates: { color: "#808080", targetMarker: "open-arrow", lineStyle: "dashed" },
} satisfies Record<string, Pick<EdgeType, "color" | "targetMarker" | "lineStyle">>;

// Preserve the historic allocation order, including the typed reference to a view object.
const nodeTypes = [
  ...universalVocabulary.nodeTypes.flatMap(({ ports: _ports, ...node }): NodeType[] =>
    node.id === "concept"
      ? [{ ...node, ...nodeStyles.concept }, viewReference]
      : [{ ...node, ...nodeStyles.annotation }],
  ),
  relationReference,
];
const nodeIds = nodeTypes.map(({ id }) => id);

export const universalProfile: Profile = {
  ...universalVocabulary,
  nodeTypes,
  edgeTypes: universalVocabulary.edgeTypes.map((edge) => ({
    ...edge,
    sources: edge.universalKind === "annotates" ? edge.sources : nodeIds,
    targets: nodeIds,
    sourceMarker: "none",
    ...(edge.universalKind ? edgeStyles[edge.universalKind] : {}),
  })),
};

import {
  type ArchimateRelationship,
  archimateVocabulary,
} from "../../subsystems/archimate/vocabulary.ts";
import { archimateTypeStyle } from "../archimate-notation.js";
import type { EdgeType, NodeType, Profile } from "../contracts.js";

const lines = {
  composition: { lineStyle: "solid", sourceMarker: "diamond-filled" },
  aggregation: { lineStyle: "solid", sourceMarker: "diamond" },
  assignment: { lineStyle: "solid", sourceMarker: "circle-filled", targetMarker: "arrow" },
  realization: { lineStyle: "dotted", targetMarker: "triangle" },
  serving: { lineStyle: "solid", targetMarker: "open-arrow" },
  access: { lineStyle: "dotted" },
  influence: { lineStyle: "dashed", targetMarker: "open-arrow" },
  association: { lineStyle: "solid" },
  triggering: { lineStyle: "solid", targetMarker: "arrow" },
  flow: { lineStyle: "dashed", targetMarker: "arrow" },
  specialization: { lineStyle: "solid", targetMarker: "triangle" },
} satisfies Record<
  ArchimateRelationship,
  Pick<EdgeType, "lineStyle" | "sourceMarker" | "targetMarker">
>;

function renderNode(node: (typeof archimateVocabulary.nodeTypes)[number]): NodeType {
  const { category, ...type } = node;
  // Origin guides the style resolver; the strict authored profile excludes
  // runtime system metadata, which composition/projection supplies later.
  const identity = { systemId: "archimate4", localTypeId: type.id };
  const style = archimateTypeStyle({ ...type, ...identity });
  if (!style) throw new Error(`Missing ArchiMate notation for ${type.id}`);
  const { family: _family, typeLabel: _typeLabel, ...appearance } = style;
  return { ...type, group: category, ...appearance };
}

const vocabulary = structuredClone(archimateVocabulary);
export const archimateProfile: Profile = {
  ...vocabulary,
  nodeTypes: vocabulary.nodeTypes.map(renderNode),
  edgeTypes: vocabulary.edgeTypes.map(({ category, ...edge }) => ({
    ...edge,
    group: category,
    color: "#42566a",
    sourceMarker: "none",
    targetMarker: "none",
    ...lines[edge.id],
  })),
};

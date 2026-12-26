import { controlDocs, scopeDocs, wbsVocabulary } from "../../subsystems/wbs/vocabulary.js";
import type { EdgeType, NodeType, Profile } from "../contracts.js";
import { planningTypeStyle } from "../planning-notation.js";

type NodeId = (typeof wbsVocabulary.nodeTypes)[number]["id"];
const nodes: Record<NodeId, Pick<NodeType, "group">> = {
  project: { group: "Scope" },
  phase: { group: "Scope" },
  deliverable: { group: "Scope" },
  "control-account": { group: "Planning and control" },
  "work-package": { group: "Planning and control" },
  "planning-package": { group: "Planning and control" },
};

type EdgeId = (typeof wbsVocabulary.edgeTypes)[number]["id"];
const edges: Record<
  EdgeId,
  Pick<EdgeType, "group" | "color" | "lineStyle" | "sourceMarker" | "targetMarker">
> = {
  decomposes: {
    group: "Scope hierarchy",
    color: "#365979",
    lineStyle: "solid",
    sourceMarker: "none",
    targetMarker: "none",
  },
};

export const wbsProfile: Profile = {
  ...wbsVocabulary,
  nodeTypes: wbsVocabulary.nodeTypes.map((type) => ({
    ...type,
    ...nodes[type.id],
    ...planningTypeStyle({ systemId: "wbs", localTypeId: type.id })!,
  })),
  edgeTypes: wbsVocabulary.edgeTypes.map((type) => ({ ...type, ...edges[type.id] })),
  viewTypes: [
    {
      id: "scope",
      label: "Scope breakdown",
      group: "Project scope",
      documentation: scopeDocs,
      description: "Show the hierarchy from project scope through its leaf packages.",
      nodeTypes: wbsVocabulary.nodeTypes.map((type) => type.id),
      edgeTypes: ["decomposes"],
    },
    {
      id: "control",
      label: "Control accounts and packages",
      group: "Project scope",
      documentation: controlDocs,
      description: "Focus on control accounts, their future scope and their defined work packages.",
      nodeTypes: ["control-account", "work-package", "planning-package"],
      edgeTypes: ["decomposes"],
    },
  ],
};

import { dfdVocabulary, documentation } from "../../subsystems/dfd/vocabulary.js";
import type { EdgeType, NodeType, Profile } from "../contracts.js";

export {
  DFD_SYSTEM_ID,
  type DfdTypeIdentity,
  dfdKind,
  isDfdDataFlow,
} from "../../subsystems/dfd/vocabulary.js";

type NodeId = (typeof dfdVocabulary.nodeTypes)[number]["id"];
const nodes: Record<NodeId, Pick<NodeType, "group" | "shape" | "icon" | "color" | "fill">> = {
  process: {
    group: "Data flow elements",
    shape: "ellipse",
    icon: "workflow",
    color: "#216b69",
    fill: "#edf9f5",
  },
  "external-entity": {
    group: "Data flow elements",
    shape: "rect",
    icon: "user",
    color: "#34577d",
    fill: "#f1f6fd",
  },
  "data-store": {
    group: "Data flow elements",
    shape: "rect",
    icon: "database",
    color: "#66527b",
    fill: "#f7f2fc",
  },
};

type EdgeId = (typeof dfdVocabulary.edgeTypes)[number]["id"];
const edges: Record<
  EdgeId,
  Pick<EdgeType, "group" | "color" | "lineStyle" | "sourceMarker" | "targetMarker">
> = {
  "data-flow": {
    group: "Data movement",
    color: "#526578",
    lineStyle: "solid",
    sourceMarker: "none",
    targetMarker: "open-arrow",
  },
};

export const dfdProfile: Profile = {
  ...dfdVocabulary,
  nodeTypes: dfdVocabulary.nodeTypes.map((type) => ({ ...type, ...nodes[type.id] })),
  edgeTypes: dfdVocabulary.edgeTypes.map((type) => ({ ...type, ...edges[type.id] })),
  viewTypes: [
    {
      id: "context",
      label: "System context",
      group: "Data flow levels",
      documentation,
      description:
        "Show the system as one process with its external sources and recipients. Data stores are filtered out. The preset does not enforce a process count or balance flows with other views.",
      nodeTypes: ["process", "external-entity"],
      edgeTypes: ["data-flow"],
    },
    {
      id: "overview",
      label: "Data flow overview",
      group: "Data flow levels",
      documentation,
      description:
        "Show the major transformations, external participants and retained data. Choose the subset and placement that explain the system at this level.",
      nodeTypes: dfdVocabulary.nodeTypes.map((type) => type.id),
      edgeTypes: ["data-flow"],
    },
    {
      id: "detail",
      label: "Process detail",
      group: "Data flow levels",
      documentation,
      description:
        "Describe a selected process using finer transformations and data flows. Reuse appropriate shared external entities and stores; connect levels with a view reference. Decomposition and balancing are authored manually.",
      nodeTypes: dfdVocabulary.nodeTypes.map((type) => type.id),
      edgeTypes: ["data-flow"],
    },
  ],
};

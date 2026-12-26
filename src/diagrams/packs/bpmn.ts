import {
  bpmnVocabulary,
  dataDocs,
  dataNodes,
  flowNodes,
  poolDocs,
  processDocs,
} from "../../subsystems/bpmn/vocabulary.js";
import type { EdgeType, NodeType, Profile } from "../contracts.js";

export {
  BPMN_SYSTEM_ID,
  type BpmnReferenceField,
  bpmnActivityIds,
  bpmnReferenceFields,
  bpmnReferenceTargetTypes,
} from "../../subsystems/bpmn/vocabulary.js";

const colors = {
  scope: "#334f65",
  event: "#1f615a",
  activity: "#244d78",
  gateway: "#785324",
  data: "#584e7a",
  artifact: "#636b75",
};

type NodeId = (typeof bpmnVocabulary.nodeTypes)[number]["id"];
const nodes: Record<NodeId, Pick<NodeType, "group" | "shape" | "icon" | "color" | "fill">> = {
  process: {
    group: "Collaboration and scope",
    shape: "group",
    icon: "workflow",
    color: colors.scope,
    fill: "#f1f6fa",
  },
  participant: {
    group: "Collaboration and scope",
    shape: "rect",
    icon: "swimlane",
    color: colors.scope,
    fill: "#f3f7fb",
  },
  lane: {
    group: "Collaboration and scope",
    shape: "rect",
    icon: "swimlane",
    color: colors.scope,
    fill: "#f7f9fb",
  },
  "start-event": {
    group: "Events",
    shape: "ellipse",
    icon: "bpmn-start",
    color: colors.event,
    fill: "#eaf8f1",
  },
  "intermediate-catch-event": {
    group: "Events",
    shape: "ellipse",
    icon: "bpmn-catch",
    color: colors.event,
    fill: "#eaf8f1",
  },
  "intermediate-throw-event": {
    group: "Events",
    shape: "ellipse",
    icon: "bpmn-throw",
    color: colors.event,
    fill: "#eaf8f1",
  },
  "boundary-event": {
    group: "Events",
    shape: "ellipse",
    icon: "bpmn-boundary",
    color: colors.event,
    fill: "#fff5e3",
  },
  "end-event": {
    group: "Events",
    shape: "ellipse",
    icon: "bpmn-end",
    color: colors.event,
    fill: "#eaf8f1",
  },
  task: {
    group: "Activities",
    shape: "rounded",
    icon: "task",
    color: colors.activity,
    fill: "#eaf2fd",
  },
  "sub-process": {
    group: "Activities",
    shape: "rounded",
    icon: "bpmn-sub-process",
    color: colors.activity,
    fill: "#eaf2fd",
  },
  "call-activity": {
    group: "Activities",
    shape: "rounded",
    icon: "bpmn-call-activity",
    color: colors.activity,
    fill: "#eaf2fd",
  },
  "exclusive-gateway": {
    group: "Gateways",
    shape: "diamond",
    icon: "bpmn-exclusive",
    color: colors.gateway,
    fill: "#fff5e3",
  },
  "inclusive-gateway": {
    group: "Gateways",
    shape: "diamond",
    icon: "bpmn-inclusive",
    color: colors.gateway,
    fill: "#fff5e3",
  },
  "parallel-gateway": {
    group: "Gateways",
    shape: "diamond",
    icon: "bpmn-parallel",
    color: colors.gateway,
    fill: "#fff5e3",
  },
  "event-based-gateway": {
    group: "Gateways",
    shape: "diamond",
    icon: "bpmn-event-based",
    color: colors.gateway,
    fill: "#fff5e3",
  },
  "complex-gateway": {
    group: "Gateways",
    shape: "diamond",
    icon: "bpmn-complex",
    color: colors.gateway,
    fill: "#fff5e3",
  },
  "data-object": {
    group: "Data and messages",
    shape: "document",
    icon: "file-text",
    color: colors.data,
    fill: "#f5effc",
  },
  "data-store": {
    group: "Data and messages",
    shape: "cylinder",
    icon: "database",
    color: colors.data,
    fill: "#f5effc",
  },
  message: {
    group: "Data and messages",
    shape: "rect",
    icon: "bpmn-message",
    color: colors.data,
    fill: "#f5effc",
  },
  "text-annotation": {
    group: "Artifacts",
    shape: "document",
    icon: "text",
    color: colors.artifact,
    fill: "#faf8ed",
  },
  group: {
    group: "Artifacts",
    shape: "group",
    icon: "group",
    color: colors.artifact,
    fill: "#f4f6f8",
  },
};

type EdgeId = (typeof bpmnVocabulary.edgeTypes)[number]["id"];
const edges: Record<
  EdgeId,
  Pick<EdgeType, "group" | "color" | "lineStyle" | "sourceMarker" | "targetMarker">
> = {
  "sequence-flow": {
    group: "Process flow",
    color: "#26394b",
    lineStyle: "solid",
    sourceMarker: "none",
    targetMarker: "arrow",
  },
  "message-flow": {
    group: "Collaboration",
    color: "#16566e",
    lineStyle: "dashed",
    sourceMarker: "circle",
    targetMarker: "open-arrow",
  },
  association: {
    group: "Artifacts",
    color: "#536275",
    lineStyle: "dotted",
    sourceMarker: "none",
    targetMarker: "none",
  },
  "data-input-association": {
    group: "Data flow",
    color: "#584e7a",
    lineStyle: "dotted",
    sourceMarker: "none",
    targetMarker: "open-arrow",
  },
  "data-output-association": {
    group: "Data flow",
    color: "#584e7a",
    lineStyle: "dotted",
    sourceMarker: "none",
    targetMarker: "open-arrow",
  },
};

export const bpmnProfile: Profile = {
  ...bpmnVocabulary,
  nodeTypes: bpmnVocabulary.nodeTypes.map((type) => ({ ...type, ...nodes[type.id] })),
  edgeTypes: bpmnVocabulary.edgeTypes.map((type) => ({ ...type, ...edges[type.id] })),
  viewTypes: [
    {
      id: "swimlanes",
      label: "Process swimlanes",
      group: "Process and collaboration",
      renderer: "swimlanes",
      interaction: "lanes",
      purpose:
        "Read canonical BPMN scope as pool and lane rows. Presentation does not assign membership.",
      nodeTypes: bpmnVocabulary.nodeTypes.map((type) => type.id),
      edgeTypes: bpmnVocabulary.edgeTypes.map((type) => type.id),
    },
    {
      id: "process",
      label: "Process flow",
      group: "Process and collaboration",
      documentation: processDocs,
      description:
        "Show the tasks, gateways and events of a process, with scope, notes and sequence flows.",
      nodeTypes: ["process", "participant", "lane", ...flowNodes, "text-annotation", "group"],
      edgeTypes: ["sequence-flow", "association"],
    },
    {
      id: "collaboration",
      label: "Collaboration",
      group: "Process and collaboration",
      documentation: poolDocs,
      description:
        "Show participants, their process flows, and the messages exchanged between them.",
      nodeTypes: [
        "process",
        "participant",
        "lane",
        ...flowNodes,
        "message",
        "text-annotation",
        "group",
      ],
      edgeTypes: ["sequence-flow", "message-flow", "association"],
    },
    {
      id: "data",
      label: "Data and information",
      group: "Process and collaboration",
      documentation: dataDocs,
      description: "Show how process activities and events read or write information.",
      nodeTypes: [
        "process",
        "participant",
        "lane",
        ...flowNodes,
        ...dataNodes,
        "message",
        "text-annotation",
        "group",
      ],
      edgeTypes: [
        "sequence-flow",
        "data-input-association",
        "data-output-association",
        "association",
      ],
    },
  ],
};

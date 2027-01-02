import type { NodeType, Profile, PropertySpec, TypeOrigin } from "../contracts.js";

export { structreeDefinitions, structreeProfile } from "../dot-local/catalog.js";

export const LEGACY_STRUCTREE_SYSTEM_ID = "structree";

const details: PropertySpec = { type: "string", label: "Details" };
const nodeTypes: NodeType[] = [
  { id: "folder", label: "Folder", shape: "group", color: "#527083", group: "Knowledge" },
  {
    id: "record",
    label: "Record",
    shape: "document",
    color: "#527083",
    group: "Knowledge",
    properties: { details },
  },
  {
    id: "memory",
    label: "Memory",
    shape: "document",
    color: "#6d5186",
    group: "Knowledge",
    properties: { details },
  },
  {
    id: "feature",
    label: "Feature",
    shape: "rounded",
    color: "#276c80",
    group: "Delivery",
    properties: { details },
  },
  {
    id: "scenario",
    label: "Scenario",
    shape: "rect",
    color: "#276c80",
    group: "Delivery",
    properties: { details },
  },
  {
    id: "task",
    label: "Task",
    shape: "rect",
    color: "#355f99",
    group: "Delivery",
    properties: {
      details,
      status: {
        type: "enum",
        label: "Status",
        options: ["todo", "doing", "done"],
        default: "todo",
      },
    },
  },
  {
    id: "test",
    label: "Test",
    shape: "hexagon",
    color: "#337352",
    group: "Delivery",
    properties: { details },
  },
];
const nodeIds = nodeTypes.map((type) => type.id);

/** Compatibility schema for persisted diagram objects and their system pins. */
export const legacyStructreeProfile: Profile = {
  id: LEGACY_STRUCTREE_SYSTEM_ID,
  version: "1.0.0",
  label: "Legacy Structree diagram",
  description: "Historical diagram objects stored by earlier editor versions.",
  nodeTypes,
  edgeTypes: [
    { id: "contains", label: "Contains", sources: ["folder"], targets: nodeIds, color: "#527083" },
    {
      id: "implements",
      label: "Implements",
      sources: ["task"],
      targets: ["feature", "scenario"],
      color: "#355f99",
    },
    {
      id: "covers",
      label: "Covers",
      sources: ["test"],
      targets: ["feature", "scenario"],
      color: "#337352",
    },
    {
      id: "traces-to",
      label: "Traces to",
      sources: nodeIds,
      targets: nodeIds,
      color: "#6d5186",
      lineStyle: "dotted",
    },
  ],
  constraints: [{ kind: "forest", edgeTypes: ["contains"] }],
};

export function isLegacyStructreeType(type: TypeOrigin | undefined): boolean {
  return type?.systemId === LEGACY_STRUCTREE_SYSTEM_ID && type.sourceKind !== "dot-local";
}

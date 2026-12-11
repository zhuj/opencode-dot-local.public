import type { PrefillParameter } from "./contracts.js";

export const limits: readonly PrefillParameter[] = [
  {
    id: "maxNodes",
    label: "Maximum nodes",
    kind: "integer",
    default: 100,
    min: 1,
    max: 500,
    description:
      "Stop with a clear error if the query would add more nodes. Narrow the scope or raise this bound.",
  },
  {
    id: "maxEdges",
    label: "Maximum relationships",
    kind: "integer",
    default: 200,
    min: 0,
    max: 1000,
    description: "Stop with a clear error if the result contains more existing relationships.",
  },
  {
    id: "edgeMode",
    label: "Connections to include",
    kind: "enum",
    default: "traversed",
    description:
      "Include only links followed by this query, or all selected existing links between its result nodes.",
    options: [
      { value: "traversed", label: "Query links only" },
      { value: "all", label: "All existing links between result nodes" },
    ],
  },
];

export const depth: Extract<PrefillParameter, { kind: "integer" }> = {
  id: "depth",
  label: "Traversal depth",
  kind: "integer",
  default: 4,
  min: 1,
  max: 12,
  description:
    "Maximum hops in the main chain. Surrounding context is added only once and is never expanded recursively.",
};

export function anchor(
  id: string,
  label: string,
  nodeTypes: readonly string[],
  systemId: string,
): Extract<PrefillParameter, { kind: "node" }> {
  return {
    id,
    label,
    nodeTypes,
    systemId,
    kind: "node",
    default: "",
    description: "Select an existing compatible object in the shared model.",
  };
}

export function toggle(
  id: string,
  label: string,
  description: string,
  defaultValue = true,
): Extract<PrefillParameter, { kind: "boolean" }> {
  return { id, label, description, kind: "boolean", default: defaultValue };
}

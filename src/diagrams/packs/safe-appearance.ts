import type { SafeEdge, SafeNode, SafeVocabulary } from "../../subsystems/safe/vocabulary/types.ts";
import type { EdgeType, NodeType, Profile } from "../contracts.js";
import { safeTypeStyle } from "../safe-notation.js";

function styles<T>(rows: [string, T][]) {
  const byId = new Map(
    rows.flatMap(([ids, value]) => ids.split(" ").map((id) => [id, value] as const)),
  );
  return (id: string): T => {
    const style = byId.get(id);
    if (!style) throw new Error(`Missing SAFe appearance for ${id}`);
    return style;
  };
}
const edgeStyle = styles<Pick<EdgeType, "color" | "lineStyle" | "sourceMarker" | "targetMarker">>([
  ["organizes", { color: "#4d5488", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["supports delivers", { color: "#256657", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["defines funds", { color: "#345386", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["governs alignsTo", { color: "#345386", lineStyle: "dashed", targetMarker: "open-arrow" }],
  ["managesBacklog tracks", { color: "#8a542d", lineStyle: "solid", targetMarker: "open-arrow" }],
  [
    "decomposesInto",
    { color: "#8a542d", lineStyle: "solid", sourceMarker: "diamond-filled", targetMarker: "none" },
  ],
  [
    "enables constrains dependsOn",
    { color: "#8a542d", lineStyle: "dashed", targetMarker: "open-arrow" },
  ],
  ["schedules plans", { color: "#655289", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["contributesTo", { color: "#346d51", lineStyle: "dashed", targetMarker: "open-arrow" }],
  ["coordinatesWith", { color: "#4d5488", lineStyle: "dotted", targetMarker: "open-arrow" }],
  ["threatens", { color: "#655289", lineStyle: "dotted", targetMarker: "open-arrow" }],
  ["takesRoleOn owns", { color: "#594d83", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["usesPipeline nextStage", { color: "#266c70", lineStyle: "solid", targetMarker: "open-arrow" }],
  [
    "containsStage",
    { color: "#266c70", lineStyle: "solid", sourceMarker: "diamond-filled", targetMarker: "none" },
  ],
  ["measuredBy", { color: "#346d51", lineStyle: "dotted", targetMarker: "open-arrow" }],
  [
    "setsOutcome prioritizes realizes",
    { color: "#226d61", lineStyle: "solid", targetMarker: "open-arrow" },
  ],
  [
    "refinesOutcome",
    { color: "#226d61", lineStyle: "solid", sourceMarker: "diamond-filled", targetMarker: "none" },
  ],
  ["informs", { color: "#85552c", lineStyle: "dotted", targetMarker: "open-arrow" }],
  ["reviews", { color: "#4b5598", lineStyle: "dashed", targetMarker: "open-arrow" }],
  ["organizedAround", { color: "#4b5598", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["frames", { color: "#336782", lineStyle: "solid", targetMarker: "open-arrow" }],
  [
    "testsHypothesis produces",
    { color: "#85552c", lineStyle: "solid", targetMarker: "open-arrow" },
  ],
  ["runsWorkflow uses", { color: "#3c5b99", lineStyle: "solid", targetMarker: "open-arrow" }],
  ["validates mitigates", { color: "#855365", lineStyle: "dashed", targetMarker: "open-arrow" }],
  ["implements", { color: "#6f5c38", targetMarker: "open-arrow" }],
  ["includes", { color: "#4d5488", sourceMarker: "diamond-filled", targetMarker: "none" }],
  ["participatesIn", { color: "#594d83", targetMarker: "open-arrow" }],
  ["approves", { color: "#52657C", lineStyle: "dashed", targetMarker: "open-arrow" }],
]);

export function renderSafeNode({ category, ...node }: SafeNode): NodeType {
  const style = safeTypeStyle({ systemId: "safe", localTypeId: node.id });
  if (!style) throw new Error(`Missing SAFe appearance for ${node.id}`);
  return {
    ...node,
    group: category,
    shape: style.shape,
    color: style.color,
    fill: style.fill,
    icon: style.icon,
  };
}
export function renderSafeEdge({ category, ...edge }: SafeEdge): EdgeType {
  return { ...edge, group: category, ...edgeStyle(edge.id) };
}
export function renderSafe(vocabulary: SafeVocabulary): Profile {
  const copy = structuredClone(vocabulary);
  return {
    ...copy,
    nodeTypes: copy.nodeTypes.map(renderSafeNode),
    edgeTypes: copy.edgeTypes.map(renderSafeEdge),
  };
}

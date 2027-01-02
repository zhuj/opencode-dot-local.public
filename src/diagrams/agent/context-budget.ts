import type { AgentSnapshotBudget } from "./contracts.js";

export const AGENT_CAPTURE_LIMITS = {
  nodes: 80,
  edges: 120,
  boundary: 40,
  snapshotBytes: 60 * 1024,
  previewBytes: 16 * 1024,
  attachments: 8,
  attachmentBytes: 128 * 1024,
} as const;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const count = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
export const agentJsonBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength;

/** Counts the actual saved payload, independently of UI labels and browser-supplied estimates. */
export function agentSnapshotBudget(snapshot: Record<string, unknown>): AgentSnapshotBudget {
  const graph = record(snapshot.graph),
    counts = record(graph.counts),
    omissions = record(graph.omissions),
    preview = record(snapshot.preview);
  const nodes = Array.isArray(graph.nodes) ? graph.nodes.length : 0,
    edges = Array.isArray(graph.edges) ? graph.edges.length : 0;
  const boundary = Array.isArray(graph.boundary) ? graph.boundary.length : 0;
  return {
    bytes: agentJsonBytes(snapshot),
    maxBytes: AGENT_CAPTURE_LIMITS.snapshotBytes,
    previewBytes:
      typeof preview.svg === "string" ? new TextEncoder().encode(preview.svg).byteLength : 0,
    maxPreviewBytes: AGENT_CAPTURE_LIMITS.previewBytes,
    nodes: {
      included: nodes,
      total: count(counts.nodes, nodes),
      limit: AGENT_CAPTURE_LIMITS.nodes,
    },
    edges: {
      included: edges,
      total: count(counts.edges, edges),
      limit: AGENT_CAPTURE_LIMITS.edges,
    },
    boundary: {
      included: boundary,
      total: count(counts.boundary, boundary),
      limit: AGENT_CAPTURE_LIMITS.boundary,
    },
    truncatedProperties: count(omissions.properties),
    shortenedLabels: count(omissions.labels),
    omittedSelectedNodes: count(omissions.selectedNodes),
    omittedSelectedEdges: count(omissions.selectedEdges),
    ...(typeof graph.propertyByteLimit === "number"
      ? { propertyByteLimit: graph.propertyByteLimit }
      : {}),
    truncated:
      graph.truncated === true ||
      preview.truncated === true ||
      count(omissions.properties) > 0 ||
      count(omissions.labels) > 0,
  };
}

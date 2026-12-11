import {
  type Bounds,
  type DiagramView,
  DomainError,
  type ModelDocument,
  type ViewSourceRetention,
} from "../contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function ids(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
}

function bounds(value: unknown): Bounds | undefined {
  const item = record(value);
  if (
    !["x", "y", "width", "height"].every(
      (key) => typeof item[key] === "number" && Number.isFinite(item[key]),
    )
  )
    return;
  return {
    x: item.x as number,
    y: item.y as number,
    width: item.width as number,
    height: item.height as number,
  };
}

/** Describe only preservation constraints, without exposing retained raw records to query input. */
export function retainedViewSources(
  files: readonly ParsedFile[],
  document: ModelDocument,
): Record<string, ViewSourceRetention> {
  const result: Record<string, ViewSourceRetention> = {};
  for (const file of files) {
    const visible = document.views[file.key];
    if (file.kind !== "view" || !visible) continue;
    const raw = record(file.data),
      nodes = record(raw.nodes),
      edges = record(raw.edges);
    const hiddenNodes = Object.keys(nodes).filter((id) => !Object.hasOwn(visible.nodes, id));
    const hiddenEdges = Object.keys(edges).filter((id) => !Object.hasOwn(visible.edges, id));
    if (!hiddenNodes.length && !hiddenEdges.length) continue;
    const generatedEdges = new Set(ids(record(raw.sourceMembership).edgeIds));
    const protectedNodes = new Set<string>(),
      manualNodes = new Set<string>();
    for (const edgeId of hiddenEdges) {
      const edge = record(edges[edgeId]);
      for (const endpoint of [edge.sourceOccurrenceId, edge.targetOccurrenceId]) {
        if (typeof endpoint !== "string" || !Object.hasOwn(visible.nodes, endpoint)) continue;
        protectedNodes.add(endpoint);
        if (!generatedEdges.has(edgeId)) manualNodes.add(endpoint);
      }
    }
    result[file.key] = {
      occurrenceIds: [...hiddenNodes, ...hiddenEdges],
      bounds: hiddenNodes.flatMap((id) => {
        const box = bounds(nodes[id]);
        return box ? [box] : [];
      }),
      protectedNodeIds: [...protectedNodes],
      manualNodeIds: [...manualNodes],
    };
  }
  return result;
}

/** A source-only edit replaces the observed part and retains the exact unobserved part. */
export function preserveHiddenViewSources(
  rawValue: unknown,
  beforeValue: unknown,
  afterValue: unknown,
): unknown {
  if (!afterValue)
    throw new DomainError(
      "VIEW_HAS_HIDDEN_SOURCES",
      "A source refresh cannot delete a retained view.",
      [],
      409,
    );
  const raw = record(rawValue),
    before = record(beforeValue),
    after = structuredClone(afterValue) as DiagramView;
  const hidden = (field: "nodes" | "edges" | "nodeHints") =>
    Object.entries(record(raw[field])).filter(([id]) => !Object.hasOwn(record(before[field]), id));
  const hiddenNodes = hidden("nodes"),
    hiddenEdges = hidden("edges");
  const occupied = new Set([...Object.keys(after.nodes), ...Object.keys(after.edges)]);
  for (const [id] of [...hiddenNodes, ...hiddenEdges])
    if (occupied.has(id)) {
      throw new DomainError(
        "RETAINED_VIEW_ID_CONFLICT",
        "A new occurrence collides with a retained source placement.",
        [],
        409,
      );
    }
  for (const [id, node] of hiddenNodes)
    Object.defineProperty(after.nodes, id, {
      value: structuredClone(node),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  for (const [id, edge] of hiddenEdges)
    Object.defineProperty(after.edges, id, {
      value: structuredClone(edge),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  const hints = hidden("nodeHints");
  if (hints.length)
    Object.assign(after, {
      nodeHints: Object.fromEntries([...Object.entries(after.nodeHints ?? {}), ...hints]),
    });

  const previousMembership = record(raw.sourceMembership);
  const hiddenNodeIds = new Set(hiddenNodes.map(([id]) => id)),
    hiddenEdgeIds = new Set(hiddenEdges.map(([id]) => id));
  const nodeIds = [
    ...new Set([
      ...(after.sourceMembership?.nodeIds ?? []),
      ...ids(previousMembership.nodeIds).filter((id) => hiddenNodeIds.has(id)),
    ]),
  ].sort();
  const edgeIds = [
    ...new Set([
      ...(after.sourceMembership?.edgeIds ?? []),
      ...ids(previousMembership.edgeIds).filter((id) => hiddenEdgeIds.has(id)),
    ]),
  ].sort();
  if (nodeIds.length || edgeIds.length) after.sourceMembership = { nodeIds, edgeIds };
  else delete after.sourceMembership;
  // A failed native observation hides placements, not the user's ownership decisions.
  // Preserve each hidden occurrence's exact manual/source/endpoint support while
  // allowing the observed part of the view to reconcile normally.
  if (after.generation) {
    const previousSupport = record(record(raw.generation).support);
    for (const [field, hiddenIds] of [
      ["nodes", hiddenNodeIds],
      ["edges", hiddenEdgeIds],
    ] as const) {
      const retained = Object.entries(record(previousSupport[field])).filter(([id]) =>
        hiddenIds.has(id),
      );
      if (retained.length)
        Object.assign(after.generation.support, {
          [field]: Object.fromEntries([
            ...Object.entries(after.generation.support[field]),
            ...structuredClone(retained),
          ]),
        });
    }
  }
  return after;
}

import type { ModelDocument, Profile, Properties } from "#diagram/contracts.js";

/**
 * Deterministic, exact-size shared graph for the real Chromium estimation benchmark.
 * This is test data, not a runtime generator. Every work item has one role and one
 * 1/2/3 SP estimate; root/sections and at most two trailing notes fill the requested
 * size. Both tree and General contain the same canonical records.
 */
export function estimationBenchmarkFixture(
  base: ModelDocument,
  profile: Profile,
  nodeCount: number,
): ModelDocument {
  if (!Number.isInteger(nodeCount) || nodeCount < 8)
    throw new Error("nodeCount must be an integer >= 8");
  const document = structuredClone(base);
  const nodeType = (kind: string) => {
    const type = profile.nodeTypes.find(
      (type) =>
        (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === kind,
    );
    if (!type) throw new Error(`Missing estimation node type ${kind}`);
    return type.id;
  };
  const edgeType = profile.edgeTypes.find(
    (type) =>
      (type.systemId ?? profile.id) === "estimation" &&
      (type.localTypeId ?? type.id) === "parent-of",
  )?.id;
  const treeType = profile.viewTypes?.find(
    (type) =>
      (type.systemId ?? profile.id) === "estimation" && (type.localTypeId ?? type.id) === "tree",
  )?.id;
  if (!edgeType || !treeType) throw new Error("Missing estimation tree vocabulary");
  const parentType = edgeType;
  document.entities = {};
  document.relationships = {};
  document.views = {
    main: { id: "main", name: "Estimation tree", viewTypeId: treeType, nodes: {}, edges: {} },
    graph: { id: "graph", name: "General", viewTypeId: "general", nodes: {}, edges: {} },
  };
  const order = new Map<string, number>();
  function node(
    id: string,
    kind: string,
    label: string,
    parent?: string,
    properties: Properties = {},
  ) {
    const index = Object.keys(document.entities).length;
    document.entities[id] = { id, type: nodeType(kind), label, properties };
    for (const view of Object.values(document.views)) {
      view.nodes[`node-${id}`] = {
        id: `node-${id}`,
        entityId: id,
        x: (index % 20) * 220,
        y: Math.floor(index / 20) * 100,
        width: 180,
        height: 60,
      };
    }
    if (!parent) return;
    const edgeId = `parent-${id}`;
    const rank = order.get(parent) ?? 0;
    order.set(parent, rank + 1);
    document.relationships[edgeId] = {
      id: edgeId,
      type: parentType,
      sourceId: parent,
      targetId: id,
      properties: { order: rank },
    };
    for (const view of Object.values(document.views)) {
      view.edges[`edge-${id}`] = {
        id: `edge-${id}`,
        relationshipId: edgeId,
        sourceOccurrenceId: `node-${parent}`,
        targetOccurrenceId: `node-${id}`,
      };
    }
  }
  node("bench-root", "root", "Benchmark estimation");
  const sections = Math.min(10, Math.max(2, Math.floor((nodeCount - 1) / 7)));
  for (let i = 0; i < sections; i++) {
    node(`section-${i}`, "section", `Section ${String(i + 1).padStart(2, "0")}`, "bench-root", {
      side: i % 2 ? "left" : "right",
    });
  }
  const tasks = Math.floor((nodeCount - 1 - sections) / 3);
  for (let i = 0; i < tasks; i++) {
    const label = String(i + 1).padStart(4, "0");
    node(`task-${i}`, "task", `Work item ${label}`, `section-${i % sections}`);
    node(`role-${i}`, "role", "coding", `task-${i}`);
    node(`estimate-${i}`, "estimate", `Estimate ${label}`, `role-${i}`, {
      optimistic: 1,
      mostLikely: 2,
      pessimistic: 3,
    });
  }
  for (let i = Object.keys(document.entities).length; i < nodeCount; i++) {
    node(`note-${i}`, "note", `Assumption ${i}`, "bench-root", { kind: "assumption" });
  }
  return document;
}

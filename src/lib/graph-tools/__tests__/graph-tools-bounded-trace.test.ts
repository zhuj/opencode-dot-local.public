import { expect, test } from "bun:test";
import { boundedTrace, createTraceIndex, type TraceLink } from "../trace.ts";

const node = (id: string) => ({ type: "custom", id });
const edge = (source: string, target: string): TraceLink => ({
  id: `${source}/${target}`,
  source: node(source),
  target: node(target),
});
const limits = { depth: 8, maxNodes: 120, maxEdges: 400, maxInspectedEdges: 20_000 };

test("bounded traversal retains cycles and diamonds while recording one shortest path", () => {
  const nodes = ["root", "a", "b", "leaf"].map(node);
  const edges = [
    edge("a", "root"),
    edge("b", "root"),
    edge("leaf", "a"),
    edge("leaf", "b"),
    edge("root", "leaf"),
  ];
  const report = boundedTrace(createTraceIndex(nodes, edges), node("root"), {
    ...limits,
    directions: ["incoming"],
  });
  expect(report.nodes).toHaveLength(4);
  expect(report.edges).toHaveLength(5);
  expect(report.directions.incoming.complete).toBe(true);
  const leaf = report.directions.incoming.paths.find((path) => path.target.id === "leaf");
  expect(leaf?.path.map((ref) => ref.id)).toEqual(["root", "a", "leaf"]);
  expect(leaf?.edgeIds).toEqual(["a/root", "leaf/a"]);
});

test("independent traversals do not change direction through a shared ancestor", () => {
  const nodes = ["root", "parent", "sibling", "own-child", "sibling-child"].map(node);
  const edges = [
    edge("root", "parent"),
    edge("sibling", "parent"),
    edge("own-child", "root"),
    edge("sibling-child", "sibling"),
  ];
  const report = boundedTrace(createTraceIndex(nodes, edges), node("root"), {
    ...limits,
    directions: ["outgoing", "incoming"],
  });
  expect(report.nodes.map((item) => item.id).sort()).toEqual(["own-child", "parent", "root"]);
  expect(report.directions.incoming.paths.map((path) => path.target.id)).toEqual([
    "root",
    "own-child",
  ]);
});

test("10k disconnected nodes do not hide late incoming edges or increase expansion work", () => {
  const nodes = Array.from({ length: 10_005 }, (_, index) => node(String(index)));
  const edges = [edge("10003", "10004"), edge("10002", "10003")];
  const report = boundedTrace(createTraceIndex(nodes, edges), node("10004"), {
    ...limits,
    directions: ["incoming"],
  });
  expect(report.nodes.map((item) => item.id)).toEqual(["10004", "10003", "10002"]);
  expect(report.inspectedEdges).toBe(2);
  expect(report.directions.incoming.complete).toBe(true);
});

test("node and edge limits stop expansion before allocating an unbounded closure", () => {
  const nodes = [
    node("root"),
    ...Array.from({ length: 10_000 }, (_, index) => node(String(index))),
  ];
  const edges = nodes.slice(1).map((item) => edge(item.id, "root"));
  const index = createTraceIndex(nodes, edges);
  const byNodes = boundedTrace(index, node("root"), {
    ...limits,
    directions: ["incoming"],
    maxNodes: 5,
  });
  expect(byNodes.nodes).toHaveLength(5);
  expect(byNodes.edges).toHaveLength(4);
  expect(byNodes.inspectedEdges).toBe(5);
  expect(byNodes.frontier).toEqual([{ ref: node("root"), direction: "incoming", reason: "nodes" }]);
  const byEdges = boundedTrace(index, node("root"), {
    ...limits,
    directions: ["incoming"],
    maxEdges: 2,
  });
  expect(byEdges.nodes).toHaveLength(3);
  expect(byEdges.edges).toHaveLength(2);
  expect(byEdges.frontier[0]?.reason).toBe("edges");
});

test("a high-degree outgoing root leaves a fair opportunity for incoming paths in both mode", () => {
  const nodes = [
    node("root"),
    node("downstream"),
    ...Array.from({ length: 1_000 }, (_, index) => node(`up-${index}`)),
  ];
  const edges = [
    edge("downstream", "root"),
    ...nodes.slice(2).map((item) => edge("root", item.id)),
  ];
  const report = boundedTrace(createTraceIndex(nodes, edges), node("root"), {
    ...limits,
    maxNodes: 5,
    directions: ["outgoing", "incoming"],
  });
  expect(report.nodes).toHaveLength(5);
  expect(report.directions.incoming.refs.map((ref) => ref.id)).toEqual(["root", "downstream"]);
  expect(report.directions.incoming.complete).toBe(true);
  expect(report.directions.outgoing.complete).toBe(false);
});

test("depth and inspection budgets report the exact expansion frontier", () => {
  const index = createTraceIndex(["root", "a", "b"].map(node), [edge("a", "root"), edge("b", "a")]);
  const depth = boundedTrace(index, node("root"), {
    ...limits,
    directions: ["incoming"],
    depth: 1,
  });
  expect(depth.nodes.map((item) => item.id)).toEqual(["root", "a"]);
  expect(depth.frontier).toEqual([{ ref: node("a"), direction: "incoming", reason: "depth" }]);
  const budget = boundedTrace(index, node("root"), {
    ...limits,
    directions: ["incoming"],
    maxInspectedEdges: 1,
  });
  expect(budget.inspectedEdges).toBe(1);
  expect(budget.directions.incoming.complete).toBe(false);
  expect(budget.frontier[0]?.reason).toBe("inspection");
  const terminal = boundedTrace(index, node("b"), {
    ...limits,
    directions: ["incoming"],
    depth: 0,
  });
  expect(terminal.directions.incoming.complete).toBe(true);
});

test("caller policy can block a node and authorize an edge in only one direction", () => {
  const index = createTraceIndex(
    ["root", "a", "b"].map(node),
    [edge("a", "root"), edge("b", "a")],
    (link, direction) => direction === "outgoing" || link.source.id !== "b",
  );
  const report = boundedTrace(index, node("root"), {
    ...limits,
    directions: ["incoming"],
    canExpand: (item) => item.id !== "a",
  });
  expect(report.nodes.map((item) => item.id)).toEqual(["root", "a"]);
  expect(report.frontier).toEqual([{ ref: node("a"), direction: "incoming", reason: "blocked" }]);
  expect(boundedTrace(index, node("a"), { ...limits, directions: ["incoming"] }).nodes).toEqual([
    node("a"),
  ]);
});

test("ambiguous identities, missing endpoints and cancellation cannot silently alter a trace", () => {
  expect(() => createTraceIndex([node("same"), node("same")], [])).toThrow(
    "Duplicate trace identity",
  );
  expect(() => createTraceIndex([node("root")], [edge("absent", "root")])).toThrow(
    "unrepresented endpoint",
  );
  const signal = AbortSignal.abort();
  expect(() => createTraceIndex([node("root")], [], undefined, signal)).toThrow();
  const index = createTraceIndex([node("root")], []);
  expect(() =>
    boundedTrace(index, node("root"), { ...limits, directions: ["incoming"], signal }),
  ).toThrow();
});

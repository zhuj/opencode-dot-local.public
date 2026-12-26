import assert from "node:assert/strict";
import test from "node:test";
import { CanvasVisibility, querySelectionOccurrences } from "../client/canvas-filter.js";
import {
  flexCardPredicate,
  viewSourceDraft,
  viewSourceFromDraft,
} from "../client/dynamic-view-ui.js";
import { nativeAttributeUpdate } from "../client/native-attribute-save.js";
import { LatestQueryTask } from "../client/query-task.js";
import type { ViewProjection, ViewSource } from "../contracts.js";
import { createDocument } from "../domain.js";
import {
  compileViewSourceBody,
  compileViewSources,
  createGraphQuerySnapshot,
} from "../graph-query.js";
import { ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import { relationObjectId } from "../relation-object-identity.js";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test("a replacement query aborts its predecessor and ignores late results without finishing the replacement", async () => {
  const task = new LatestQueryTask<string>(),
    first = deferred<string>(),
    second = deferred<string>();
  let firstSignal: AbortSignal | undefined;
  const before = task.run((signal) => {
    firstSignal = signal;
    return first.promise;
  });
  const after = task.run(() => second.promise);
  assert.equal(firstSignal?.aborted, true);
  first.resolve("obsolete");
  assert.equal(await before, undefined);
  assert.equal(task.pending, true);
  second.resolve("current");
  assert.equal(await after, "current");
  assert.equal(task.pending, false);
});

test("Clear and dialog close prevent cancelled work from publishing even when the executor ignores abort", async () => {
  const task = new LatestQueryTask<string>(),
    pending = deferred<string>();
  const result = task.run(() => pending.promise);
  task.cancel();
  pending.reject(new Error("late worker error"));
  assert.equal(await result, undefined);
  const closing = deferred<string>(),
    next = task.run(() => closing.promise);
  task.dispose();
  closing.resolve("closed");
  assert.equal(await next, undefined);
  let called = false;
  assert.equal(
    await task.run(async () => {
      called = true;
      return "never";
    }),
    undefined,
  );
  assert.equal(called, false);
});

test("a current query error remains actionable and a fresh query can recover", async () => {
  const task = new LatestQueryTask<string>();
  await assert.rejects(
    task.run(async () => {
      throw new Error("Invalid jq");
    }),
    /Invalid jq/,
  );
  assert.equal(task.pending, false);
  assert.equal(await task.run(async () => "valid"), "valid");
});

test("native attribute edits preserve omitted source attributes and body and reject stale files", () => {
  const source = {
    type: "project",
    id: "p",
    entityId: "native-p",
    path: "projects/p.md",
    checksum: "captured",
    partial: false,
    object: {
      id: "p",
      title: "Original title",
      requirements: ["r1"],
      metadata: { old: true },
      tags: { team: "old" },
      flex: [{ type: "risk", card: { score: 1 } }],
    },
    body: "\nAuthored **Markdown**, unchanged.\n",
  };
  const update = nativeAttributeUpdate(source, "captured", {
    metadata: { nested: { value: 0 } },
    flex: [{ type: "risk", card: { score: 2 } }],
  });
  assert.deepEqual(update, {
    expectedChecksum: "captured",
    body: source.body,
    object: {
      id: "p",
      title: "Original title",
      requirements: ["r1"],
      metadata: { old: true, nested: { value: 0 } },
      tags: { team: "old" },
      flex: [{ type: "risk", card: { score: 2 } }],
    },
  });
  assert.deepEqual(source.object.tags, { team: "old" });
  assert.throws(
    () => nativeAttributeUpdate({ ...source, checksum: "newer" }, "captured", {}),
    /native source changed/,
  );
});

const view: ViewProjection = {
  id: "view",
  name: "View",
  viewTypeId: "general",
  all: false,
  hiddenNodeCount: 0,
  hiddenEdgeCount: 0,
  nodes: {
    a1: { id: "a1", entityId: "a", x: 0, y: 0, width: 100, height: 60 },
    a2: { id: "a2", entityId: "a", x: 100, y: 0, width: 100, height: 60 },
    b: { id: "b", entityId: "b", x: 200, y: 0, width: 100, height: 60 },
  },
  edges: {
    e1: { id: "e1", relationshipId: "edge", sourceOccurrenceId: "a1", targetOccurrenceId: "b" },
    e2: { id: "e2", relationshipId: "edge", sourceOccurrenceId: "a2", targetOccurrenceId: "b" },
  },
};

test("semantic query results preserve repeated occurrences and add edge endpoints as visibility context only", () => {
  assert.deepEqual(
    querySelectionOccurrences(view, { nodeIds: ["a"], edgeIds: ["edge"], contextNodeIds: ["b"] }),
    {
      nodeIds: ["a1", "a2"],
      edgeIds: ["e1", "e2"],
      contextNodeIds: ["b"],
    },
  );
  assert.deepEqual(
    querySelectionOccurrences(view, { nodeIds: [], edgeIds: ["edge"], contextNodeIds: [] }),
    {
      nodeIds: [],
      edgeIds: ["e1", "e2"],
      contextNodeIds: ["a1", "a2", "b"],
    },
  );
  assert.deepEqual(
    querySelectionOccurrences(view, {
      nodeIds: ["outside"],
      edgeIds: ["outside"],
      contextNodeIds: [],
    }),
    {
      nodeIds: [],
      edgeIds: [],
      contextNodeIds: [],
    },
  );
});

function linkedLabelView(): ViewProjection {
  const result = structuredClone(view);
  for (const [id, entityId] of [
    ["label-base", relationObjectId("edge")],
    ["label-note", relationObjectId("annotation")],
    ["note", "note"],
    ["nested-note", "nested-note"],
    ["free-card", relationObjectId("edge")],
  ]) {
    result.nodes[id] = { id, entityId, x: 100, y: 120, width: 120, height: 60 };
  }
  result.edges.annotation = {
    id: "annotation",
    relationshipId: "annotation",
    sourceOccurrenceId: "note",
    targetOccurrenceId: "label-base",
  };
  result.edges.nested = {
    id: "nested",
    relationshipId: "nested",
    sourceOccurrenceId: "nested-note",
    targetOccurrenceId: "label-note",
  };
  result.nodeHints = {
    "label-base": { edgeOccurrenceId: "e1" },
    "label-note": { edgeOccurrenceId: "annotation" },
  };
  return result;
}

test("filtered annotation links retain the exact backing occurrence and transitive endpoints as context", () => {
  const linked = linkedLabelView(),
    before = structuredClone(linked);
  assert.deepEqual(
    querySelectionOccurrences(linked, {
      nodeIds: ["nested-note"],
      edgeIds: ["nested"],
      contextNodeIds: [],
    }),
    {
      nodeIds: ["nested-note"],
      edgeIds: ["nested"],
      contextNodeIds: ["a1", "b", "label-base", "label-note", "note"],
      contextEdgeIds: ["annotation", "e1"],
    },
  );
  assert.deepEqual(
    linked,
    before,
    "temporary filtering never changes saved membership or label bindings",
  );
});

test("matching a label occurrence adds its backing edge but free relation cards and unrelated hints stay independent", () => {
  const linked = linkedLabelView();
  assert.deepEqual(
    querySelectionOccurrences(linked, {
      nodeIds: [relationObjectId("edge")],
      edgeIds: [],
      contextNodeIds: [],
    }),
    {
      nodeIds: ["free-card", "label-base"],
      edgeIds: [],
      contextNodeIds: ["a1", "b"],
      contextEdgeIds: ["e1"],
    },
  );
  delete linked.nodeHints?.["label-base"];
  assert.deepEqual(
    querySelectionOccurrences(linked, {
      nodeIds: [relationObjectId("edge")],
      edgeIds: [],
      contextNodeIds: [],
    }),
    {
      nodeIds: ["free-card", "label-base"],
      edgeIds: [],
      contextNodeIds: [],
    },
  );
  linked.nodeHints = { "label-base": { edgeOccurrenceId: "annotation" } };
  assert.deepEqual(
    querySelectionOccurrences(linked, {
      nodeIds: [relationObjectId("edge")],
      edgeIds: [],
      contextNodeIds: [],
    }),
    {
      nodeIds: ["free-card", "label-base"],
      edgeIds: [],
      contextNodeIds: [],
    },
  );
});

test("All model uses canonical relation pointers for filter context without requiring saved hints", () => {
  const linked = linkedLabelView();
  linked.id = "@all";
  linked.all = true;
  delete linked.nodeHints;
  delete linked.edges.e2;
  assert.deepEqual(
    querySelectionOccurrences(linked, { nodeIds: [], edgeIds: ["nested"], contextNodeIds: [] }),
    {
      nodeIds: [],
      edgeIds: ["nested"],
      contextNodeIds: ["a1", "b", "label-base", "label-note", "nested-note", "note"],
      contextEdgeIds: ["annotation", "e1"],
    },
  );
});

test("cyclic label context closes finitely and a directly matched backing edge is never duplicated as context", () => {
  const linked = linkedLabelView();
  linked.edges.e1.targetOccurrenceId = "label-note";
  assert.deepEqual(
    querySelectionOccurrences(linked, {
      nodeIds: [],
      edgeIds: ["annotation", "edge"],
      contextNodeIds: [],
    }),
    {
      nodeIds: [],
      edgeIds: ["annotation", "e1", "e2"],
      contextNodeIds: ["a1", "a2", "b", "label-base", "label-note", "note"],
    },
  );
  assert.deepEqual(
    querySelectionOccurrences(linked, { nodeIds: [], edgeIds: ["annotation"], contextNodeIds: [] }),
    {
      nodeIds: [],
      edgeIds: ["annotation"],
      contextNodeIds: ["a1", "label-base", "label-note", "note"],
      contextEdgeIds: ["e1"],
    },
  );
});

interface Child {
  id: string;
  args?: Record<string, unknown>;
  children?: Child[];
  selected?: boolean;
}
class Root {
  children: Child[] = [];
  index = new Map<string, Child>();
  constructor(children: Child[]) {
    for (const child of children) this.add(child);
  }
  add(child: Child) {
    this.children.push(child);
    this.index.set(child.id, child);
    for (const port of child.children ?? []) this.index.set(port.id, port);
  }
  remove(child: Child) {
    this.children.splice(this.children.indexOf(child), 1);
    this.index.delete(child.id);
    for (const port of child.children ?? []) this.index.delete(port.id);
  }
  removeAll() {
    this.children = [];
    this.index.clear();
  }
}
const node = (id: string): Child => ({
  id: `node:${id}`,
  args: { entityId: id },
  selected: true,
  children: [{ id: `port:${id}` }],
});

test("hidden nodes, ports and edges leave the interaction index; Clear restores the same geometry and order", () => {
  const a = node("a"),
    b = node("b"),
    edge = { id: "edge:e", args: { relationshipId: "e" } };
  const root = new Root([a, b, edge]);
  const filter = new CanvasVisibility<Child>();
  filter.set(["node:a"]);
  filter.apply(root);
  assert.deepEqual([...root.index.keys()], ["node:a", "port:a"]);
  assert.equal(b.selected, false);
  filter.set(undefined);
  filter.apply(root);
  assert.deepEqual(root.children, [a, b, edge]);
  assert.equal(root.index.get("node:b"), b);
  assert.equal(root.index.get("port:b"), b.children?.[0]);
});

test("filtering a fresh server model never resurrects objects from an older base snapshot or retained feedback", () => {
  const filter = new CanvasVisibility<Child>();
  filter.set(["node:a"]);
  const first = new Root([node("a"), node("b")]);
  filter.apply(first);
  const freshA = node("a"),
    feedback = { id: "creation-feedback" };
  const next = new Root([freshA, feedback]);
  filter.apply(next);
  next.remove(feedback);
  filter.set(undefined);
  filter.apply(next);
  assert.deepEqual(next.children, [freshA]);
  assert.equal(next.index.has("node:b"), false);
  assert.equal(next.index.has("creation-feedback"), false);
});

test("a compact publication replaces the retained topology even when its runtime root is reused", () => {
  const a = node("a"),
    hidden = node("hidden"),
    added = node("added");
  const root = new Root([a, hidden]),
    filter = new CanvasVisibility<Child>();
  filter.set(["node:a"]);
  filter.apply(root);
  assert.deepEqual(filter.children(root), [a, hidden], "a delta sees hidden canonical nodes");
  root.removeAll();
  root.add(hidden);
  root.add(added);
  filter.apply(root, true);
  assert.deepEqual(root.children, [], "the active filter still applies to new topology");
  filter.set(undefined);
  filter.apply(root);
  assert.deepEqual(root.children, [hidden, added]);
  assert.equal(
    root.index.has("node:a"),
    false,
    "deleted nodes cannot return when the filter is cleared",
  );
  assert.equal(
    root.index.get("node:added"),
    added,
    "new nodes survive subsequent transient redraws",
  );
});

test("a visible backing edge retains its label proxy while hidden edges and their proxies leave the interaction index", () => {
  const a = node("a"),
    b = node("b");
  const edge = { id: "edge:visible", args: { relationshipId: "visible" } };
  const hiddenEdge = { id: "edge:hidden", args: { relationshipId: "hidden" } };
  const proxy = (id: string, backing: string): Child => ({
    id: `node:${id}`,
    selected: true,
    args: { entityId: relationObjectId(backing), edgeLabelAnchor: true, edgeOccurrenceId: backing },
  });
  const visibleJoin = proxy("visible-join", "visible"),
    hiddenJoin = proxy("hidden-join", "hidden");
  const card = { id: "node:free-card", args: { entityId: relationObjectId("hidden") } };
  const root = new Root([a, b, edge, hiddenEdge, visibleJoin, hiddenJoin, card]);
  const filter = new CanvasVisibility<Child>();
  filter.set(["node:a", "node:b", "edge:visible", "node:free-card"]);
  filter.apply(root);
  assert.equal(
    root.index.get(visibleJoin.id),
    visibleJoin,
    "the visible label remains connectable even though its proxy is not a logical query result",
  );
  assert.equal(
    root.index.get(card.id),
    card,
    "a selected independent relation card does not depend on its backing edge being shown",
  );
  assert.equal(root.index.has(hiddenEdge.id), false);
  assert.equal(root.index.has(hiddenJoin.id), false);
  assert.equal(hiddenJoin.selected, false);
  filter.set([hiddenJoin.id]);
  filter.apply(root);
  assert.deepEqual(
    root.children,
    [],
    "a raw proxy ID cannot expose an otherwise hidden edge endpoint",
  );
  filter.set(undefined);
  filter.apply(root);
  assert.deepEqual(root.children, [a, b, edge, hiddenEdge, visibleJoin, hiddenJoin, card]);
});

test("label proxy visibility checks exact backing identity and follows compact model replacements", () => {
  const edge = { id: "edge:base", args: { relationshipId: "base" } };
  const join: Child = {
    id: "node:join",
    args: { entityId: relationObjectId("base"), edgeLabelAnchor: true, edgeOccurrenceId: "base" },
  };
  const mismatch: Child = {
    id: "node:mismatch",
    args: { entityId: relationObjectId("other"), edgeLabelAnchor: true, edgeOccurrenceId: "base" },
  };
  const root = new Root([edge, join, mismatch]),
    filter = new CanvasVisibility<Child>();
  filter.set(["edge:base", "node:mismatch"]);
  filter.apply(root);
  assert.deepEqual(root.children, [edge, join]);
  root.removeAll();
  root.add(join);
  filter.apply(root, true);
  assert.deepEqual(
    root.children,
    [],
    "removing the backing edge removes its remaining join from interactions",
  );
  filter.set(undefined);
  filter.apply(root);
  assert.deepEqual(
    root.children,
    [],
    "clearing the filter never resurrects a deleted backing edge",
  );
});

test("the source editor round-trips typed values, literal key paths, disabled sources and authoritative custom jq", () => {
  const source: ViewSource = {
    id: "stable-source",
    name: "Named source",
    enabled: false,
    viewTypeId: "general",
    expression: "{nodeIds:[.nodes[].id],edgeIds:[]}",
    nodeFilters: [
      { field: "properties", path: ["score.limit"], operator: "equals", value: 0 },
      { field: "metadata", path: ["active"], operator: "equals", value: false },
      { field: "metadata", path: ["explicitNull"], operator: "equals", value: null },
      { field: "tags", path: ["team"], operator: "contains", value: "", caseSensitive: false },
      { field: "metadata", path: ["nested", "literal.dot"], operator: "notExists" },
    ],
    edgeFilters: [{ field: "expression", operator: "matches", value: '.type == "parent"' }],
  };
  const draft = viewSourceDraft(source);
  assert.equal(draft.custom, true);
  assert.deepEqual(viewSourceFromDraft(draft), source);
  draft.expression = "";
  assert.throws(() => viewSourceFromDraft(draft), /explicitly choose/);
  draft.custom = false;
  assert.equal(viewSourceFromDraft(draft).expression, undefined);
  assert.deepEqual(viewSourceFromDraft(draft).nodeFilters, source.nodeFilters);
  assert.deepEqual(source.nodeFilters?.[0].path, ["score.limit"]);
});

test("UI builder drafts and quick search execute the real shared jq engine, including custom-query authority", async () => {
  const profile = new ProfileRegistry().get("mindmap");
  const document = createDocument(
    { id: "query-ui", name: "Query UI", profileId: profile.id },
    profile,
  );
  document.entities = {
    a: {
      id: "a",
      type: "topic",
      label: "Alpha",
      properties: { "score.limit": 0 },
      metadata: { active: false, explicitNull: null },
      flex: [
        { type: "risk", card: { score: 1 } },
        { type: "note", card: { score: 99 } },
      ],
    },
    b: {
      id: "b",
      type: "topic",
      label: "Beta",
      properties: { "score.limit": 5 },
      metadata: { active: true },
      flex: [{ type: "risk", card: { score: 3 } }],
    },
  };
  document.relationships = {
    link: {
      id: "link",
      type: "parent",
      label: "Link",
      sourceId: "a",
      targetId: "b",
      properties: {},
    },
  };
  const snapshot = createGraphQuerySnapshot(document, profile, undefined, { now: 123 });
  const source = viewSourceFromDraft(
    viewSourceDraft({
      id: "source",
      nodeFilters: [
        { field: "properties", path: ["score.limit"], operator: "equals", value: 0 },
        { field: "metadata", path: ["active"], operator: "equals", value: false },
        { field: "metadata", path: ["explicitNull"], operator: "exists" },
      ],
    }),
  );
  const runner = createQueryRunner();
  try {
    const matching = await runner.run(snapshot, {
      expression: compileViewSources(profile, [source]),
      resultKind: "selection",
    });
    assert.deepEqual(matching.selection, { nodeIds: ["a"], edgeIds: [], contextNodeIds: [] });
    const quick = await runner.run(snapshot, {
      expression: compileViewSources(profile, [], {
        empty: "all",
        quick: { text: "ALPHA", kind: "node" },
      }),
    });
    assert.deepEqual(quick.selection, matching.selection);
    const custom = {
      ...source,
      expression: '{nodeIds:[.nodes[] | select(.id == "b") | .id],edgeIds:[]}',
    };
    const explicit = await runner.run(snapshot, {
      expression: compileViewSources(profile, [custom]),
    });
    assert.deepEqual(explicit.selection, { nodeIds: ["b"], edgeIds: [], contextNodeIds: [] });
    const promoted = { ...source, expression: compileViewSourceBody(source) };
    const generated = await runner.run(snapshot, {
      expression: compileViewSources(profile, [promoted]),
    });
    assert.deepEqual(generated.selection, matching.selection);
    const card = {
      id: "card-condition",
      nodeFilters: [
        {
          field: "expression" as const,
          operator: "matches" as const,
          value: flexCardPredicate("risk", {
            field: "properties",
            path: ["score"],
            operator: "gte",
            value: 3,
          }),
        },
      ],
    };
    const cards = await runner.run(snapshot, { expression: compileViewSources(profile, [card]) });
    assert.deepEqual(
      cards.selection,
      { nodeIds: ["b"], edgeIds: [], contextNodeIds: [] },
      "another card type with a high score must not satisfy this risk-card condition",
    );
  } finally {
    runner.dispose();
  }
});

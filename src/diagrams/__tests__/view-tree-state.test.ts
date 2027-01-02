import assert from "node:assert/strict";
import test from "node:test";
import {
  clampScrollPosition,
  navigateViewTree,
  ViewTreeNavigation,
  type ViewTreeRow,
  ViewTreeState,
  viewTreeAncestors,
  viewTreeFocusId,
  viewTreeScrollOffset,
  visibleViewTreeRows,
} from "../client/view-tree-state.js";

const rows: ViewTreeRow[] = [
  { view: { id: "all" }, depth: 0, hasChildren: false },
  { view: { id: "root" }, depth: 0, hasChildren: true },
  { view: { id: "child" }, depth: 1, parentId: "root", hasChildren: true },
  { view: { id: "grandchild" }, depth: 2, parentId: "child", hasChildren: false },
  { view: { id: "sibling" }, depth: 1, parentId: "root", hasChildren: false },
  { view: { id: "other" }, depth: 0, hasChildren: false },
];
const ids = (state: ViewTreeState): string[] =>
  visibleViewTreeRows(rows, state.collapsedIds).map((row) => row.view.id);

test("restoring scroll after a tree re-render keeps the position but clamps to the new content", () => {
  assert.equal(clampScrollPosition(240, 1000, 300), 240);
  assert.equal(clampScrollPosition(900, 1000, 300), 700);
  assert.equal(clampScrollPosition(240, 200, 300), 0);
  assert.equal(clampScrollPosition(-5, 1000, 300), 0);
});

test("collapsing a subtree retains nested expansion choices and keeps unrelated roots visible", () => {
  const state = new ViewTreeState("sidebar");
  state.setExpanded("child", false);
  assert.deepEqual(ids(state), ["all", "root", "child", "sibling", "other"]);
  state.setExpanded("root", false);
  assert.deepEqual(ids(state), ["all", "root", "other"]);
  state.setExpanded("root", true);
  assert.deepEqual(ids(state), ["all", "root", "child", "sibling", "other"]);
  state.setExpanded("child", true);
  assert.equal(ids(state).length, rows.length);
});

test("reopening the same tree restores collapsed branches without leaking to another model or surface", () => {
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value);
    },
  };
  const first = new ViewTreeState("model-a:manager", storage);
  first.setExpanded("root", false);
  assert.deepEqual(ids(new ViewTreeState("model-a:manager", storage)), ["all", "root", "other"]);
  assert.equal(ids(new ViewTreeState("model-a:sidebar", storage)).length, rows.length);
  assert.equal(ids(new ViewTreeState("model-b:manager", storage)).length, rows.length);
});

test("bulk collapse and revealing a selected descendant preserve other branch choices", () => {
  const state = new ViewTreeState("tree");
  state.collapseAll(rows);
  assert.deepEqual([...state.collapsedIds], ["root", "child"]);
  assert.deepEqual(ids(state), ["all", "root", "other"]);
  state.reveal(rows, "child");
  assert.deepEqual(ids(state), ["all", "root", "child", "sibling", "other"]);
  assert.equal(
    state.isExpanded("child"),
    false,
    "Revealing a view expands its ancestors, not its own subtree.",
  );
  state.reveal(rows, "grandchild");
  assert.equal(ids(state).length, rows.length);
  state.collapseAll(rows);
  state.expandAll();
  assert.equal(ids(state).length, rows.length);
});

test("arrow keys traverse only visible rows and expand or collapse before moving through a branch", () => {
  const collapsed = new Set(["root", "child"]);
  assert.deepEqual(navigateViewTree(rows, collapsed, "root", "ArrowDown"), { focusId: "other" });
  assert.deepEqual(navigateViewTree(rows, collapsed, "other", "ArrowUp"), { focusId: "root" });
  assert.deepEqual(navigateViewTree(rows, collapsed, "root", "ArrowRight"), {
    focusId: "root",
    expanded: true,
  });
  collapsed.delete("root");
  assert.deepEqual(navigateViewTree(rows, collapsed, "root", "ArrowRight"), { focusId: "child" });
  assert.deepEqual(navigateViewTree(rows, collapsed, "child", "ArrowLeft"), { focusId: "root" });
  assert.deepEqual(navigateViewTree(rows, collapsed, "root", "ArrowLeft"), {
    focusId: "root",
    expanded: false,
  });
  assert.deepEqual(navigateViewTree(rows, collapsed, "child", "Home"), { focusId: "all" });
  assert.deepEqual(navigateViewTree(rows, collapsed, "child", "End"), { focusId: "other" });
  assert.equal(navigateViewTree(rows, collapsed, "root", "Enter"), undefined);
  assert.equal(navigateViewTree(rows, collapsed, "grandchild", "ArrowDown"), undefined);
});

test("search navigation exposes matching paths without changing saved collapse state", () => {
  const collapsed = new Set(["root", "child"]);
  assert.deepEqual(navigateViewTree(rows, collapsed, "root", "ArrowRight", true), {
    focusId: "child",
  });
  assert.deepEqual(navigateViewTree(rows, collapsed, "child", "ArrowRight", true), {
    focusId: "grandchild",
  });
  assert.deepEqual(navigateViewTree(rows, collapsed, "child", "ArrowLeft", true), {
    focusId: "root",
  });
  assert.deepEqual([...collapsed], ["root", "child"]);
});

test("preference failures and malformed saved values leave tree controls usable", () => {
  for (const value of ["invalid JSON", "{}", '[1, null, "root"]']) {
    const state = new ViewTreeState("tree", {
      getItem: () => value,
      setItem: () => {
        throw new Error("Storage blocked");
      },
    });
    assert.doesNotThrow(() => {
      state.expandAll();
      state.collapseAll(rows);
      state.reveal(rows, "grandchild");
    });
    assert.equal(ids(state).length, rows.length);
  }
  const blocked = new ViewTreeState("tree", {
    getItem: () => {
      throw new Error("Storage blocked");
    },
    setItem: () => {
      throw new Error("Storage blocked");
    },
  });
  blocked.setExpanded("root", false);
  assert.deepEqual(ids(blocked), ["all", "root", "other"]);
});

test("ancestor lookup stops on a transient cycle and ignores missing selections", () => {
  const cycle: ViewTreeRow[] = [
    { view: { id: "a" }, parentId: "b", depth: 0, hasChildren: true },
    { view: { id: "b" }, parentId: "a", depth: 1, hasChildren: true },
  ];
  assert.deepEqual(viewTreeAncestors(cycle, "a"), ["b"]);
  assert.deepEqual(viewTreeAncestors(rows, "grandchild"), ["child", "root"]);
  assert.deepEqual(viewTreeAncestors(rows, "missing"), []);
});

test("a live navigation reveals once, even if the tree did not render the intermediate view", () => {
  const navigation = new ViewTreeNavigation();
  const state = new ViewTreeState("sidebar");
  const treeRows = [
    ...rows.slice(0, -1),
    { view: { id: "other" }, depth: 0, hasChildren: true },
    { view: { id: "other-child" }, depth: 1, parentId: "other", hasChildren: false },
  ];
  state.collapseAll(treeRows);
  const open = (viewId: string) => navigation.open({ modelId: "model", viewId });
  open("grandchild");
  navigation.reveal(treeRows, state);
  assert(ids(state).includes("grandchild"));
  assert.deepEqual([...state.collapsedIds], ["other"]);

  state.setExpanded("root", false);
  open("grandchild");
  navigation.reveal(treeRows, state);
  assert(!ids(state).includes("grandchild"), "A same-view rebuild respects manual collapse.");

  open("other");
  open("grandchild");
  navigation.reveal(treeRows, state);
  assert(ids(state).includes("grandchild"));
});

test("opening the same view ID in a different model reveals that model’s branch", () => {
  const navigation = new ViewTreeNavigation();
  const first = new ViewTreeState("first");
  const second = new ViewTreeState("second");
  navigation.open({ modelId: "first", viewId: "grandchild" });
  navigation.reveal(rows, first);
  first.setExpanded("root", false);
  second.setExpanded("root", false);
  navigation.open({ modelId: "second", viewId: "grandchild" });
  navigation.reveal(rows, second);
  assert(ids(second).includes("grandchild"));
  assert(!ids(first).includes("grandchild"));
});

test("explicit reveal preserves the active address and gives the current row back as its focus target", () => {
  const navigation = new ViewTreeNavigation();
  const state = new ViewTreeState("sidebar");
  navigation.open({ modelId: "model", viewId: "grandchild" });
  navigation.reveal(rows, state);
  state.collapseAll(rows);
  assert.equal(navigation.reveal(rows, state, true), "grandchild");
  assert(ids(state).includes("grandchild"));
  state.setExpanded("child", false);
  navigation.reveal(rows, state);
  assert(!ids(state).includes("grandchild"), "Locate does not schedule another reveal.");
});

test("locating a distant row scrolls only as far as necessary within the tree", () => {
  const viewport = { position: 220, scrollSize: 2400, clientSize: 160 };
  assert.equal(viewTreeScrollOffset({ ...viewport, targetStart: 1800, targetEnd: 1831 }), 1891);
  assert.equal(viewTreeScrollOffset({ ...viewport, targetStart: -28, targetEnd: 3 }), 192);
  assert.equal(viewTreeScrollOffset({ ...viewport, targetStart: 60, targetEnd: 91 }), 220);
  assert.equal(viewTreeScrollOffset({ ...viewport, targetStart: -8, targetEnd: 180 }), 220);
});

test("a rebuild keeps the focused row or falls back to its visible ancestor", () => {
  const state = new ViewTreeState("sidebar");
  const focus = () =>
    viewTreeFocusId(rows, new Set(ids(state)), { currentId: "other", focusedId: "grandchild" });
  assert.equal(focus(), "grandchild");
  state.setExpanded("root", false);
  assert.equal(focus(), "root");
});

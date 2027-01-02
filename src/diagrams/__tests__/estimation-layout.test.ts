import assert from "node:assert/strict";
import test from "node:test";
import type { EstimationTree, EstimationTreeNode } from "../../subsystems/estimation/contracts.ts";
import { layoutEstimationTree } from "../estimation-layout.js";

function fixture(): EstimationTree {
  const nodes: EstimationTreeNode[] = [];
  const add = (
    id: string,
    parentId: string | null,
    kind: EstimationTreeNode["kind"],
    label = id,
  ) => {
    const parent = nodes.find((node) => node.id === parentId);
    const node: EstimationTreeNode = {
      id,
      parentId,
      parentRelationshipId: parentId ? `e-${id}` : null,
      type: kind,
      kind,
      label,
      properties: {},
      childIds: [],
      depth: (parent?.depth ?? -1) + 1,
      pathIds: [...(parent?.pathIds ?? []), id],
      pathLabels: [...(parent?.pathLabels ?? []), label],
      order: parent?.childIds.length ?? 0,
      side: "auto",
    };
    parent?.childIds.push(id);
    nodes.push(node);
  };
  add("root", null, "root", "Release estimation");
  for (let branch = 0; branch < 5; branch++) {
    add(`stage-${branch}`, "root", "section", "Stage with a deliberately long descriptive title");
    for (let task = 0; task < branch + 1; task++) {
      const id = `task-${branch}-${task}`;
      add(id, `stage-${branch}`, "task");
      add(`${id}-type`, id, "role", "Analysis");
      add(`${id}-sp`, `${id}-type`, "estimate");
    }
  }
  return {
    roots: ["root"],
    nodes,
    hierarchy: [],
    boundaryHierarchy: [],
    crossLinks: [],
    externalNodes: [],
    diagnostics: [],
    valid: true,
  };
}

test("estimation layout is deterministic, two-sided, and free of node overlaps", () => {
  const tree = fixture(),
    initial = structuredClone(tree);
  const layout = layoutEstimationTree(tree);
  assert.deepEqual(layout, layoutEstimationTree(tree));
  assert.deepEqual(tree, initial, "presentation must not mutate semantic data");
  assert.equal(layout.nodes.length, tree.nodes.length);
  assert.ok(layout.nodes.some((node) => node.side === "left"));
  assert.ok(layout.nodes.some((node) => node.side === "right"));
  for (let i = 0; i < layout.nodes.length; i++)
    for (let j = i + 1; j < layout.nodes.length; j++) {
      const a = layout.nodes[i],
        b = layout.nodes[j];
      assert.ok(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
        `${a.id} overlaps ${b.id}`,
      );
    }
});

test("collapse only changes derived visibility and respects explicit branch side", () => {
  const tree = fixture();
  tree.nodes.find((node) => node.id === "stage-0")!.side = "left";
  const layout = layoutEstimationTree(tree, { collapsed: new Set(["stage-4"]) });
  assert.equal(layout.nodes.find((node) => node.id === "stage-0")!.side, "left");
  assert.ok(layout.nodes.some((node) => node.id === "stage-4"));
  assert.ok(!layout.nodes.some((node) => node.id.startsWith("task-4")));
  assert.equal(tree.nodes.filter((node) => node.kind === "estimate").length, 15);
});

test("partial views retain disconnected members as visible roots and empty views are finite", () => {
  const tree = fixture();
  const layout = layoutEstimationTree(tree, {
    visibleIds: new Set(["task-0-0", "task-0-0-type", "task-0-0-sp"]),
  });
  assert.deepEqual(layout.roots, ["task-0-0"]);
  assert.equal(layout.nodes.length, 3);
  assert.deepEqual(layoutEstimationTree(tree, { visibleIds: new Set() }).bounds, {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });
});

test("deep chains do not consume the JavaScript call stack", () => {
  const tree: EstimationTree = {
    roots: ["n0"],
    nodes: [],
    hierarchy: [],
    boundaryHierarchy: [],
    crossLinks: [],
    externalNodes: [],
    diagnostics: [],
    valid: true,
  };
  for (let i = 0; i < 3000; i++)
    tree.nodes.push({
      id: `n${i}`,
      type: "task",
      kind: "task",
      label: "Work",
      properties: {},
      parentId: i ? `n${i - 1}` : null,
      parentRelationshipId: i ? `e${i}` : null,
      childIds: i < 2999 ? [`n${i + 1}`] : [],
      depth: i,
      pathIds: [],
      pathLabels: [],
      order: 0,
      side: "auto",
    });
  const result = layoutEstimationTree(tree);
  assert.equal(result.nodes.length, 3000);
  assert.ok(Number.isFinite(result.bounds.width));
});

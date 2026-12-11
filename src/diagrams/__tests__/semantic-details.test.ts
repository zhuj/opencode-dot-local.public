import assert from "node:assert/strict";
import test from "node:test";
import {
  DIAGRAM_LABEL_MODE_KEY,
  diagramLabelMode,
  RetainedSvgLabel,
  readDiagramLabelMode,
  setDiagramLabelMode,
  simplifyDiagramLabels,
} from "../client/semantic-details.js";
import { ViewportCullEntry } from "../client/viewport-culling.js";

test("overview labels use hysteresis and preserve explicit full-detail and invalid-zoom fallbacks", () => {
  assert.equal(simplifyDiagramLabels(0.24, false, "auto"), true);
  assert.equal(simplifyDiagramLabels(0.25, false, "auto"), false);
  assert.equal(simplifyDiagramLabels(0.29, true, "auto"), true);
  assert.equal(simplifyDiagramLabels(0.3, true, "auto"), false);
  assert.equal(simplifyDiagramLabels(0.0001, false, "auto"), true);
  assert.equal(simplifyDiagramLabels(0.0001, true, "all"), false);
  for (const zoom of [0, -1, NaN, Infinity])
    assert.equal(simplifyDiagramLabels(zoom, true, "auto"), false);
});

test("label preference tolerates unavailable storage and only persists the presentation choice", () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
  };
  const unavailable = {
    getItem: (): string | null => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  try {
    assert.equal(readDiagramLabelMode(storage), "auto");
    setDiagramLabelMode("all", storage);
    assert.equal(diagramLabelMode(), "all");
    assert.deepEqual([...entries], [[DIAGRAM_LABEL_MODE_KEY, "all"]]);
    assert.equal(readDiagramLabelMode(storage), "all");
    assert.equal(readDiagramLabelMode(unavailable), "auto");
    setDiagramLabelMode("auto", unavailable);
    assert.equal(diagramLabelMode(), "auto");
    entries.set(DIAGRAM_LABEL_MODE_KEY, "unrecognized");
    assert.equal(readDiagramLabelMode(storage), "auto");
  } finally {
    setDiagramLabelMode("auto", storage);
  }
});

class TreeNode {
  parentNode?: TreeNode;
  children: TreeNode[] = [];
  replacements = 0;
  constructor(
    readonly name: string,
    private readonly root = false,
  ) {}
  get isConnected(): boolean {
    return this.root || this.parentNode?.isConnected === true;
  }
  get ownerDocument() {
    return { createComment: () => new TreeNode("#comment") };
  }
  add(child: TreeNode): void {
    this.children.push(child);
    child.parentNode = this;
  }
  contains(child: TreeNode): boolean {
    return child === this || (child.parentNode !== undefined && this.contains(child.parentNode));
  }
  replaceWith(next: TreeNode): void {
    const parent = this.parentNode;
    if (!parent) return;
    parent.children[parent.children.indexOf(this)] = next;
    next.parentNode = parent;
    this.parentNode = undefined;
    parent.replacements++;
  }
}

test("overview text survives viewport detachment and restores exact node identity and sibling order", () => {
  const viewport = new TreeNode("viewport", true),
    group = new TreeNode("node"),
    sibling = new TreeNode("edge");
  const body = new TreeNode("body"),
    caption = new TreeNode("caption"),
    line = new TreeNode("line"),
    hit = new TreeNode("hit");
  viewport.add(group);
  viewport.add(sibling);
  group.add(body);
  group.add(caption);
  group.add(hit);
  caption.add(line);
  const label = new RetainedSvgLabel(caption as unknown as Element),
    culling = new ViewportCullEntry(group as unknown as Element);
  label.show(false);
  assert.deepEqual(
    group.children.map((child) => child.name),
    ["body", "#comment", "hit"],
  );
  assert.equal(label.contains(line as unknown as Element), true);
  assert.equal(label.contains(body as unknown as Element), false);
  label.show(false);
  assert.equal(group.replacements, 1, "idle paints do not mutate children");
  culling.show(false);
  assert.equal(
    label.contains(line as unknown as Element),
    true,
    "retained text remains valid within a retained parent",
  );
  label.show(true);
  assert.deepEqual(group.children, [body, caption, hit]);
  assert.equal(caption.isConnected, false);
  label.show(false); // A zoom change can happen while the whole node is offscreen.
  assert.equal(label.contains(caption as unknown as Element), true);
  culling.show(true);
  assert.equal(caption.isConnected, false);
  label.show(true);
  assert.deepEqual(viewport.children, [group, sibling]);
  assert.deepEqual(group.children, [body, caption, hit]);
  assert.equal(line.isConnected, true);
  assert.equal(label.contains(line as unknown as Element), false);
  label.show(true);
  assert.equal(group.replacements, 4);
});

test("unattached text remains untouched rather than becoming an orphaned retained subtree", () => {
  const text = new TreeNode("text"),
    label = new RetainedSvgLabel(text as unknown as Element);
  label.show(false);
  label.show(true);
  assert.equal(label.contains(text as unknown as Element), false);
  assert.equal(text.parentNode, undefined);
});

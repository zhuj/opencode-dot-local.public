import assert from "node:assert/strict";
import test from "node:test";
import {
  intersectsViewport,
  renderedBounds,
  sceneFontEpoch,
  ViewportCullEntry,
} from "../client/viewport-culling.js";

const viewport = {
  zoom: 1,
  scroll: { x: 0, y: 0 },
  canvasBounds: { x: 30, y: 20, width: 800, height: 600 },
};

test("viewport culling retains crossing edges, external labels, boundary strokes and very small zoom", () => {
  assert.equal(intersectsViewport({ x: -500, y: 100, width: 2_000, height: 0 }, viewport), true);
  // Bounds belong to the complete group, including a label/marker in the viewport.
  assert.equal(intersectsViewport({ x: 700, y: 200, width: 2_000, height: 50 }, viewport), true);
  assert.equal(intersectsViewport({ x: 992, y: 30, width: 10, height: 10 }, viewport), true);
  assert.equal(intersectsViewport({ x: 993, y: 30, width: 10, height: 10 }, viewport), false);
  assert.equal(
    intersectsViewport({ x: 0, y: 0, width: 130, height: 80 }, viewport, 2_000, 100),
    false,
  );
  assert.equal(
    intersectsViewport(
      { x: 0, y: 0, width: 130, height: 80 },
      { ...viewport, scroll: { x: 1_800, y: 0 } },
      2_000,
      100,
    ),
    true,
  );
  assert.equal(
    intersectsViewport({ x: 39_000, y: 0, width: 130, height: 80 }, { ...viewport, zoom: 0.02 }),
    true,
  );
  assert.equal(intersectsViewport(undefined, viewport), true);
  assert.equal(intersectsViewport({ x: NaN, y: 0, width: 10, height: 10 }, viewport), true);
  assert.equal(
    intersectsViewport({ x: 10_000, y: 0, width: 10, height: 10 }, { ...viewport, zoom: 0 }),
    true,
  );
});

class TreeNode {
  parentNode?: TreeNode;
  children: TreeNode[] = [];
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
  }
}

test("detached groups retain identity and descendants and restore exactly in their original sibling order", () => {
  const root = new TreeNode("viewport", true),
    a = new TreeNode("a"),
    b = new TreeNode("b"),
    c = new TreeNode("c"),
    label = new TreeNode("label");
  root.add(a);
  root.add(b);
  root.add(c);
  b.add(label);
  const entry = new ViewportCullEntry(b as unknown as Element);
  entry.show(false);
  const placeholder = root.children[1];
  assert.deepEqual(
    root.children.map((child) => child.name),
    ["a", "#comment", "c"],
  );
  assert.equal(b.isConnected, false);
  assert.equal(label.isConnected, false);
  assert.equal(entry.contains(label as unknown as Element), true);
  assert.equal(entry.contains(a as unknown as Element), false);
  entry.show(false);
  assert.equal(root.children[1], placeholder);
  entry.show(true);
  assert.deepEqual(root.children, [a, b, c]);
  assert.equal(label.isConnected, true);
  entry.show(true);
  assert.deepEqual(root.children, [a, b, c]);
  entry.show(false);
  entry.show(true);
  assert.equal(root.children[1], b);
});

test("unmeasurable SVG stays visible and font loading invalidates captured bounds", () => {
  const element = (getBBox?: () => unknown) => ({ getBBox }) as unknown as Element;
  assert.equal(renderedBounds(element()), undefined);
  assert.equal(
    renderedBounds(
      element(() => {
        throw new Error("unmeasurable");
      }),
    ),
    undefined,
  );
  assert.equal(renderedBounds(element(() => ({ x: 0, y: 0, width: 0, height: 0 }))), undefined);
  assert.deepEqual(renderedBounds(element(() => ({ x: -100, y: -20, width: 300, height: 60 }))), {
    x: -100,
    y: -20,
    width: 300,
    height: 60,
  });
  class Fonts extends EventTarget {
    status = "loaded";
  }
  const fonts = new Fonts(),
    descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { fonts } });
  try {
    const before = sceneFontEpoch();
    assert.equal(typeof before, "number");
    assert.equal(sceneFontEpoch(), before);
    fonts.status = "loading";
    fonts.dispatchEvent(new Event("loading"));
    assert.equal(sceneFontEpoch(), undefined);
    fonts.status = "loaded";
    fonts.dispatchEvent(new Event("loadingdone"));
    assert.notEqual(sceneFontEpoch(), before);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

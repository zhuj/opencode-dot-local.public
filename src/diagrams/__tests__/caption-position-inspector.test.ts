import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  bindCaptionPositionFields,
  bindCaptionPositionMode,
  CaptionPositionDraft,
  seedCaptionPosition,
} from "../client/caption-position-inspector.js";
import { enhanceSearchableSelect } from "../client/searchable-select.js";
import { effectiveLabelAppearance, routeCaption } from "../edge-labels.js";

const points = [
  { x: 0, y: 0 },
  { x: 150, y: 0 },
  { x: 150, y: 90 },
  { x: 260, y: 90 },
];

test("automatic presets follow the current route and only the boxed preset centers on it", () => {
  const view = { labelPosition: "auto-follow-background" } as const;
  const options = {
    routing: "smooth",
    appearance: effectiveLabelAppearance(undefined, view),
  } as const;
  for (const path of [points, [points[0], points[2]]]) {
    const centered = routeCaption("Caption", path, options);
    assert(centered?.box);
    const seed = seedCaptionPosition("Caption", path, options);
    assert.equal(seed?.offset, 0);
    const placed = routeCaption("Caption", path, { ...options, placement: seed });
    assert(placed);
    assert(
      Math.hypot(placed.center.x - centered.center.x, placed.center.y - centered.center.y) < 0.01,
    );
    for (const position of ["auto-horizontal", "auto-follow"] as const) {
      const appearance = effectiveLabelAppearance({ position }, view);
      const caption = routeCaption("Caption", path, { ...options, appearance });
      assert(caption);
      assert.equal(caption.box, undefined);
      assert.equal(caption.angle === 0, position === "auto-horizontal");
      assert.notDeepEqual(caption.center, centered.center);
    }
  }
});

test("opening Custom seeds from the visible automatic caption without authoring a placement", () => {
  const options = { routing: "polyline" } as const;
  const seed = seedCaptionPosition("Caption", points, options);
  assert.deepEqual(seed, { segment: 1, ratio: 0.5, offset: -22 });
  const draft = new CaptionPositionDraft();
  draft.open(seed);
  assert(draft.custom);
  assert.deepEqual(draft.fields, { segment: 1, percent: 50, offset: -22 });
  assert.equal(draft.placement, null);
  assert.equal(draft.auto(), false);
  assert.equal(draft.custom, false);
});

test("a Smooth seed projects the rendered center and edits save a curve placement", () => {
  const options = { routing: "smooth" } as const;
  const automatic = routeCaption("First\nSecond", points, options);
  const seed = seedCaptionPosition("First\nSecond", points, options);
  assert(automatic && seed);
  assert.equal(seed.basis, "curve");
  assert(seed.segment > 0);
  const placed = routeCaption("First\nSecond", points, { ...options, placement: seed });
  assert(placed);
  assert(
    Math.hypot(placed.center.x - automatic.center.x, placed.center.y - automatic.center.y) < 0.01,
  );
  const draft = new CaptionPositionDraft();
  draft.open(seed);
  const fields = draft.fields;
  assert(fields);
  assert.equal(draft.edit(fields, "smooth"), false);
  assert.equal(draft.edit({ ...fields, offset: NaN }, "smooth"), false);
  assert.equal(draft.placement, null);
  assert.equal(draft.edit({ ...fields, offset: 0 }, "smooth"), true);
  assert.deepEqual(draft.placement, { ...seed, offset: 0 });
  assert.equal(draft.auto(), true);
  assert.equal(draft.placement, null);
});

test("saved legacy coordinates survive untouched and rounded display never rewrites their exact ratio", () => {
  const legacy = { segment: 1, ratio: 0.1234567890123456, offset: 16 };
  const draft = new CaptionPositionDraft(legacy);
  const fields = draft.fields;
  assert(fields);
  assert.equal(draft.edit(fields, "smooth"), false);
  assert.deepEqual(draft.placement, legacy);
  assert.equal(draft.edit({ ...fields, offset: 8 }, "smooth"), true);
  assert.deepEqual(draft.placement, { ...legacy, offset: 8, basis: "curve" });

  const straight = new CaptionPositionDraft(legacy);
  assert.equal(straight.edit({ ...fields, percent: 49 }, "polyline"), true);
  assert.deepEqual(straight.placement, { ...legacy, ratio: 0.49 });
  assert.equal(straight.auto(), true);
  assert.equal(straight.placement, null);
});

test("a retained Custom seed survives rebuilding without becoming a pending save", () => {
  const seed = { segment: 2, ratio: 0.53123456789012, offset: -12, basis: "curve" } as const;
  const original = new CaptionPositionDraft();
  original.open(seed);
  const rebuilt = new CaptionPositionDraft(null, { seed });
  assert(rebuilt.custom);
  assert.equal(rebuilt.placement, null);
  assert.deepEqual(rebuilt.fields, original.fields);
  assert.equal(new CaptionPositionDraft().custom, false);
});

test("a hidden or unroutable caption starts with empty fields and needs a complete valid edit", () => {
  assert.equal(seedCaptionPosition("", points, { routing: "smooth" }), undefined);
  const draft = new CaptionPositionDraft();
  draft.open(undefined);
  assert(draft.custom);
  assert.equal(draft.fields, undefined);
  assert.equal(draft.edit({ segment: 1, percent: NaN, offset: 0 }, "smooth"), false);
  assert.equal(draft.placement, null);
  assert.equal(draft.edit({ segment: 1, percent: 25, offset: 0 }, "smooth"), true);
  assert.deepEqual(draft.placement, { segment: 1, ratio: 0.25, offset: 0, basis: "curve" });
});

test("the inspector renders a labeled native Position select", () => {
  const source = readFileSync(new URL("../client/main.ts", import.meta.url), "utf8");
  const inspector = source.split("const positionMode =")[1]?.split("const dragHelp =")[0] ?? "";
  assert(inspector.startsWith(' document.createElement("select")'));
  assert(inspector.includes('positionMode.id = "edge-caption-position-mode"'));
  assert(inspector.includes('positionMode.setAttribute("data-native-select", "")'));
  assert(inspector.includes('setText("label", "Position")'));
  assert(inspector.includes("positionModeLabel.htmlFor = positionMode.id"));
  assert(inspector.includes("Object.entries(captionPositionNames)"));
  assert(inspector.includes('new Option("Custom", "custom")'));
  assert(inspector.includes('const positionControls = document.createElement("fieldset")'));
  assert(inspector.includes("positionControls.disabled = !position.custom"));
});
class InspectorEvent extends Event {
  stopped = false;
  override stopPropagation(): void {
    this.stopped = true;
    super.stopPropagation();
  }
}

class NumericField extends EventTarget {
  required = false;
  validity = { valid: true };
  constructor(public valueAsNumber: number) {
    super();
  }
}

test("native input and change events stage only a real edit or clear", () => {
  const mode = Object.assign(new EventTarget(), { value: "auto" });
  const inputs = {
    segment: new NumericField(1),
    percent: new NumericField(50),
    offset: new NumericField(-22),
  };
  const draft = new CaptionPositionDraft();
  const seed = { segment: 1, ratio: 0.5, offset: -22 };
  const captured: Array<typeof draft.placement> = [];
  let opens = 0;
  bindCaptionPositionMode(mode, {
    open: () => {
      opens++;
      draft.open(seed);
    },
    reset: () => draft.auto(),
  });
  bindCaptionPositionFields(inputs, (values) => void draft.edit(values, "polyline"));
  const dispatch = (field: EventTarget, name: string) => {
    const event = new InspectorEvent(name, { bubbles: true });
    field.dispatchEvent(event);
    if (!event.stopped) captured.push(draft.placement);
  };
  const select = (value: string) => {
    mode.value = value;
    dispatch(mode, "input");
    dispatch(mode, "change");
  };

  select("custom");
  assert.equal(opens, 1);
  assert(draft.custom);
  assert.deepEqual(draft.fields, { segment: 1, percent: 50, offset: -22 });
  assert.deepEqual(captured, []);
  select("auto");
  assert.equal(draft.custom, false);
  select("auto");
  assert.deepEqual(captured, []);

  select("custom");
  inputs.offset.valueAsNumber = -18;
  dispatch(inputs.offset, "input");
  assert.deepEqual(captured, [{ ...seed, offset: -18 }]);
  select("custom");
  assert.deepEqual(draft.placement, { ...seed, offset: -18 });
  assert.equal(captured.length, 1);
  select("auto");
  assert.equal(draft.custom, false);
  assert.deepEqual(captured, [{ ...seed, offset: -18 }, null]);
  select("auto");
  assert.equal(captured.length, 2);
});

test("extra spacing targets the caption inspector rather than node geometry", () => {
  const source = readFileSync(new URL("../client/main.ts", import.meta.url), "utf8");
  assert(
    source.includes(
      'captionPlacement.className = "inspector-geometry-group edge-caption-inspector"',
    ),
  );
  const css = readFileSync(new URL("../client/style.css", import.meta.url), "utf8");
  assert(
    css.includes(
      ".inspector-geometry-group.edge-caption-inspector { margin-block-start: var(--edit-space-md); }",
    ),
  );
});

test("a marked Position select keeps the native popup while ordinary selects enhance", () => {
  const select = (marked: boolean) => {
    const classes = new Set<string>();
    const attributes = new Map<string, string>();
    if (marked) attributes.set("data-native-select", "");
    return Object.assign(new EventTarget(), {
      multiple: false,
      size: 0,
      hasAttribute: (name: string) => attributes.has(name),
      classList: classes,
      setAttribute: (name: string, value: string) => attributes.set(name, value),
    });
  };
  const native = select(true);
  const ordinary = select(false);
  assert.equal(Reflect.apply(enhanceSearchableSelect, undefined, [native]), native);
  Reflect.apply(enhanceSearchableSelect, undefined, [ordinary]);
  assert.equal(native.classList.has("searchable-select"), false);
  assert.equal(ordinary.classList.has("searchable-select"), true);
});

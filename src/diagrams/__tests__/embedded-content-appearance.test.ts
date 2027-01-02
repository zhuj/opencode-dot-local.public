import assert from "node:assert/strict";
import test from "node:test";
import {
  type BpmnCaption,
  type BpmnPrimitive,
  bpmnAppearance,
  bpmnCaptionLines,
} from "../bpmn-appearance.js";
import type { NodeType, Properties } from "../contracts.js";
import { dfdAppearance } from "../dfd-appearance.js";
import {
  type EmbeddedNodeAppearance,
  embeddedNodeAppearance,
  embeddedNodeClipPrimitives,
} from "../embedded-node-appearance.js";
import { nodeAppearance } from "../node-appearance.js";
import { nodeBodyPrimitives } from "../node-body.js";
import type { NodeAppearanceOptions } from "../node-style.js";
import { archimateProfile } from "../packs/archimate.js";
import { bpmnProfile } from "../packs/bpmn.js";
import { classProfile } from "../packs/class.js";
import { dfdProfile } from "../packs/dfd.js";
import { universalProfile } from "../packs/universal.js";
import { ProfileRegistry } from "../profiles.js";

const width = 360,
  height = 260;
const registered = (types: readonly NodeType[], id: string): NodeType => {
  const type = types.find((type) => type.id === id);
  assert(type, `Registered ${id} node type`);
  return type;
};
const memory = registered(new ProfileRegistry().get("memory").nodeTypes, "memory");
const classifier = registered(classProfile.nodeTypes, "classifier");
const annotation = registered(universalProfile.nodeTypes, "annotation");
const bpmn = (id: string): NodeType => ({
  ...registered(bpmnProfile.nodeTypes, id),
  systemId: "bpmn",
  localTypeId: id,
});
const dfd = (id: string): NodeType => ({
  ...registered(dfdProfile.nodeTypes, id),
  systemId: "dfd",
  localTypeId: id,
});
const outline = (parts: readonly BpmnPrimitive[]) => parts.filter((part) => part.outline);

/** Placement belongs to the layout; a glyph's own paths, children and paint are its identity. */
function intrinsic(parts: readonly BpmnPrimitive[]): unknown[] {
  return parts.map((part) => ({
    ...part,
    attrs: Object.fromEntries(
      Object.entries(part.attrs).filter(([key]) => !["x", "y", "transform"].includes(key)),
    ),
  }));
}
function embedded(
  type: NodeType,
  properties: Properties = {},
  options: NodeAppearanceOptions = {},
  w = width,
  h = height,
): EmbeddedNodeAppearance {
  const appearance = embeddedNodeAppearance(type, w, h, properties, options);
  assert(appearance, `Embedded appearance for ${type.systemId ?? ""}:${type.id}`);
  return appearance;
}
function captionBottom(caption: BpmnCaption): number {
  return caption.rows
    ? caption.y + (caption.rows - 1) * (caption.fontSize + 2) + caption.fontSize * 0.3
    : 0;
}
function readableBody(appearance: EmbeddedNodeAppearance, w = width, h = height): void {
  const { content, footer, graphic } = appearance;
  assert(Object.values(content).every(Number.isFinite), "Content geometry must be finite");
  assert(content.width > 0 && content.height > 0, "An expanded node has usable content space");
  assert(
    content.x >= 0 &&
      content.y >= 0 &&
      content.x + content.width <= w &&
      content.y + content.height <= h,
    "Content stays inside its occurrence bounds",
  );
  assert(
    content.y >= Math.max(captionBottom(graphic.caption), captionBottom(graphic.typeCaption)),
    "Content must not cover the title or type label",
  );
  for (const primitive of graphic.status?.primitives ?? [])
    assert(
      content.y >= Number(primitive.attrs.y) + Number(primitive.attrs.height),
      "Content must not cover authored status",
    );
  assert(
    content.y + content.height < footer.y - footer.fontSize,
    "The read-only footer has its own line",
  );
  assert(
    footer.x >= 0 && footer.x + footer.width <= w && footer.y <= h,
    "Footer stays inside its occurrence bounds",
  );
  assert.equal(graphic.caption.placement, "header");
}

test("memory and class embeds retain their normal shell, glyph and authored paint without changing normal cards", () => {
  const cases: NodeType[] = [
    memory,
    classifier,
    { ...classifier, color: "#D5E6FF", fill: "#10213A", shape: "hexagon", icon: "flag" },
    { ...classifier, color: "#667788", fill: "transparent", icon: "<&>" },
  ];
  for (const type of cases) {
    const properties = { status: "in_review" },
      options = { instanceId: `unchanged:${type.id}:${type.fill}` };
    const before = structuredClone({ type, properties, options });
    const normal = nodeAppearance(type, width, height, properties, options)!;
    const preview = embedded(type, properties, options),
      graphic = preview.graphic;
    assert.equal(graphic.shape, normal.shape);
    assert.equal(graphic.notation, normal.notation);
    assert.equal(graphic.kind, normal.kind);
    assert.deepEqual(
      outline(graphic.primitives),
      outline(normal.primitives),
      "Full-sized shell and paint remain identical",
    );
    assert.deepEqual(
      intrinsic(graphic.primitives.filter((part) => !part.outline)),
      intrinsic(normal.primitives.filter((part) => !part.outline)),
      "Original icon geometry is retained when moved into the header",
    );
    assert.equal(graphic.ink, normal.ink);
    assert.equal(graphic.status?.label, normal.status?.label);
    assert(graphic.caption.y < normal.caption.y, "The title moves to the upper side");
    readableBody(preview);
    assert.deepEqual(
      { type, properties, options },
      before,
      "Embedding must not mutate shared style or source objects",
    );
    assert.deepEqual(
      nodeAppearance(type, width, height, properties, options),
      normal,
      "Subsequent normal cards are unchanged",
    );
  }
});

test("ArchiMate masks and native symbols and the universal note fold survive embedding", () => {
  for (const id of ["applicationComponent", "goal", "role"]) {
    const type = registered(archimateProfile.nodeTypes, id),
      options = { fallbackSystemId: "archimate4", instanceId: `native:${id}` };
    const normal = nodeAppearance(type, width, height, {}, options)!;
    const preview = embedded(type, {}, options);
    assert.equal(preview.graphic.notation, "archimate");
    assert.deepEqual(outline(preview.graphic.primitives), outline(normal.primitives));
    assert.deepEqual(
      intrinsic(preview.graphic.primitives.filter((part) => !part.outline)),
      intrinsic(normal.primitives.filter((part) => !part.outline)),
      "Nested glyph paths, local mask references, shape and paint remain intact",
    );
    readableBody(preview);
  }
  const normalNote = nodeBodyPrimitives(annotation, width, height);
  const preview = embedded(annotation);
  assert.equal(preview.graphic.notation, "annotation");
  assert.equal(preview.graphic.shape, "document");
  assert.deepEqual(
    preview.graphic.primitives.map((part) => ({ tag: part.tag, attrs: part.attrs })),
    normalNote.map((part) => ({
      tag: part.tag,
      attrs: Object.fromEntries(
        Object.entries(part.attributes).filter(([, value]) => value !== undefined),
      ),
    })),
    "The authored note color and folded corner must not become a generic card",
  );
  readableBody(preview);
});

test("BPMN expanded bodies keep their activity, scope, data, message and gateway notation", () => {
  const kinds = [
    "task",
    "call-activity",
    "sub-process",
    "process",
    "participant",
    "lane",
    "message",
    "data-object",
    "data-store",
    "text-annotation",
    "exclusive-gateway",
    "inclusive-gateway",
    "complex-gateway",
  ];
  const properties = { taskKind: "service", loopKind: "multi-instance-parallel", collection: true };
  for (const kind of kinds) {
    const type = bpmn(kind),
      normal = bpmnAppearance(type, width, height, properties)!;
    const preview = embedded(type, properties),
      graphic = preview.graphic;
    assert.equal(graphic.notation, "bpmn");
    assert.equal(graphic.kind, kind);
    assert.equal(graphic.shape, type.shape);
    assert.deepEqual(
      outline(graphic.primitives),
      outline(normal.primitives),
      `${kind}: native shell geometry, paint and line weight`,
    );
    assert.deepEqual(
      graphic.primitives.map((part) => [part.tag, part.part]),
      normal.primitives.map((part) => [part.tag, part.part]),
      `${kind}: semantic markers must not be dropped or replaced`,
    );
    if (kind !== "message")
      assert.deepEqual(
        intrinsic(graphic.primitives.filter((part) => !part.outline)),
        intrinsic(normal.primitives.filter((part) => !part.outline)),
        `${kind}: marker geometry is preserved independently of position`,
      );
    readableBody(preview);
    if (kind === "lane" || kind === "participant") {
      const rail = graphic.primitives.find((part) => part.part === "swimlane-header")!;
      assert(
        preview.content.x > Number(rail.attrs.width),
        "Embedded content stays clear of the vertical lane rail",
      );
    }
    if (kind === "task" || kind === "call-activity" || kind === "sub-process")
      assert(
        preview.footer.y < height - 18,
        "The footer stays clear of loop and collapsed markers",
      );
  }
});

test("DFD keeps circles and open stores, while an unrelated type called process keeps its own notation", () => {
  for (const kind of ["process", "external-entity", "data-store"])
    for (const [w, h] of [
      [width, height],
      [height, height],
    ]) {
      const type = dfd(kind),
        normal = dfdAppearance(type, w!, h!)!;
      const preview = embedded(type, {}, {}, w, h);
      assert.equal(preview.graphic.notation, "dfd");
      assert.deepEqual(
        preview.graphic.primitives,
        normal.primitives,
        "Original DFD geometry and paint are authoritative",
      );
      readableBody(preview, w, h);
    }
  const foreign: NodeType = {
    ...dfd("process"),
    systemId: "customer",
    localTypeId: "process",
    icon: "flag",
  };
  assert.equal(embedded(foreign, {}, { fallbackSystemId: "dfd" }).graphic.notation, "general");
});

test("content clipping uses a closed annotation area and the actual circular, diamond and cylinder shells", () => {
  const note = embedded(bpmn("text-annotation"));
  const before = structuredClone(note.graphic),
    clip = embeddedNodeClipPrimitives(note.graphic);
  assert.equal(clip.length, 1);
  assert.equal(
    clip[0]!.tag,
    "rect",
    "An open bracket path cannot clip readable annotation content",
  );
  assert.deepEqual(
    [clip[0]!.attrs.x, clip[0]!.attrs.y, clip[0]!.attrs.width, clip[0]!.attrs.height],
    [0, 0, width, height],
  );
  assert.deepEqual(
    note.graphic,
    before,
    "Building clipping geometry must not repaint the visible bracket",
  );
  const cases = [
    embedded(dfd("process"), {}, {}, height, height),
    embedded(bpmn("exclusive-gateway")),
    embedded(bpmn("data-store")),
  ];
  for (const preview of cases) {
    const source = outline(preview.graphic.primitives),
      clips = embeddedNodeClipPrimitives(preview.graphic);
    assert.deepEqual(
      clips.map((part) => part.tag),
      source.map((part) => part.tag),
    );
    for (const [index, part] of clips.entries()) {
      for (const key of ["d", "points", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height"])
        assert.equal(
          part.attrs[key],
          source[index]!.attrs[key],
          `The ${preview.graphic.shape} clip retains ${key}`,
        );
      assert.equal(part.attrs.fill, "#fff");
      assert.equal(part.attrs.stroke, "none");
      assert(
        !Object.keys(part.attrs).some((key) => key.startsWith("data-")),
        "Clips do not duplicate node identity attributes",
      );
    }
  }
  for (const type of [dfd("process"), bpmn("exclusive-gateway")]) {
    const { content, graphic } = embedded(type);
    for (const x of [content.x, content.x + content.width])
      for (const y of [content.y, content.y + content.height]) {
        const dx = Math.abs((x - width / 2) / (width / 2)),
          dy = Math.abs((y - height / 2) / (height / 2));
        assert(
          graphic.shape === "diamond" ? dx + dy <= 1 : dx * dx + dy * dy <= 1,
          `Usable ${graphic.shape} content corners must not be truncated by its own outline`,
        );
      }
  }
});

test("long header labels truncate within their allotted width and stay below relocated message marks", () => {
  const title =
    "A deliberately long title that must stay readable above the embedded content and end with an ellipsis";
  for (const type of [
    memory,
    classifier,
    bpmn("message"),
    bpmn("exclusive-gateway"),
    bpmn("data-store"),
    annotation,
  ]) {
    const preview = embedded(type),
      { graphic } = preview;
    const lines = bpmnCaptionLines(title, graphic.caption);
    assert(lines.length > 0 && lines.length <= graphic.caption.rows);
    assert(
      lines.at(-1)!.text.endsWith("…"),
      "Overflow is disclosed rather than painting past the allotted title area",
    );
    assert(lines.at(-1)!.y + graphic.caption.fontSize * 0.3 < preview.content.y);
    readableBody(preview);
  }
  const message = embedded(bpmn("message"));
  const flap = message.graphic.primitives.find((part) => part.part === "message-flap")!;
  const points = [...String(flap.attrs.d).matchAll(/(?:M|L)\s*([-\d.]+),([-\d.]+)/g)].map(
    (match) => [Number(match[1]), Number(match[2])],
  );
  assert.equal(
    points.length,
    3,
    "The envelope remains recognizable by its two connected flap diagonals",
  );
  assert.equal(points[0]![0], 0);
  assert.equal(points[2]![0], width);
  assert.equal(points[1]![0], width / 2);
  assert(
    Math.max(...points.map((point) => point[1]!)) <
      message.graphic.caption.y - message.graphic.caption.fontSize,
    "The relocated envelope flap must not run through a long header title",
  );
});

test("empty, negative and non-finite dimensions never create embedded notation or invalid clipping geometry", () => {
  for (const type of [
    memory,
    classifier,
    annotation,
    bpmn("task"),
    bpmn("message"),
    bpmn("text-annotation"),
    dfd("process"),
    dfd("data-store"),
  ]) {
    for (const [w, h] of [
      [0, height],
      [width, 0],
      [-1, height],
      [width, -1],
      [NaN, height],
      [width, Infinity],
    ])
      assert.equal(
        embeddedNodeAppearance(type, w!, h!),
        undefined,
        `${type.id}: ${w} × ${h} should not create a graphic`,
      );
  }
});

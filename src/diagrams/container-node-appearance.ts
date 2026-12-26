import { type BpmnCaption, bpmnAppearance } from "./bpmn-appearance.js";
import type { Bounds, NodeType, Properties } from "./contracts.js";
import { embeddedNodeAppearance } from "./embedded-node-appearance.js";
import { type NodeAppearance, type NodeAppearanceOptions, nodeInk } from "./node-style.js";

export interface ContainerNodeAppearance {
  graphic: NodeAppearance;
  /** Local coordinates of the title band, or the native pool/lane title rail. */
  header: Bounds;
  /** A conservative rectangle inside the native shell, clear of its title and symbols. */
  content: Bounds;
  /** Local regions that a descendant connection must not cross. Includes the header. */
  reserved: Bounds[];
}

const captionBottom = (caption: BpmnCaption): number =>
  caption.rows < 1
    ? 0
    : caption.y + (caption.rows - 1) * (caption.fontSize + 2) + caption.fontSize * 0.3;

/** Expanded groups retain their own notation; only their caption and glyph use the upper band. */
export function containerNodeAppearance(
  type: NodeType,
  width: number,
  height: number,
  properties: Readonly<Properties> = {},
  options: NodeAppearanceOptions & { populated?: boolean } = {},
): ContainerNodeAppearance | undefined {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  const normalized = type.systemId
    ? type
    : {
        ...type,
        systemId: options.fallbackSystemId,
        localTypeId: type.localTypeId ?? type.id.split(":").at(-1),
      };
  const native = bpmnAppearance(normalized, width, height, properties);
  const pad = Math.min(8, width * 0.08, height * 0.08);
  if (native && ["participant", "lane"].includes(native.kind)) {
    // A swimlane's title belongs in its standard vertical rail, even when empty.
    const rail = Math.min(24, width / 5);
    const header = { x: 0, y: 0, width: rail, height };
    return {
      graphic: {
        notation: "bpmn",
        kind: native.kind,
        shape: type.shape,
        primitives: native.primitives,
        caption: native.caption,
        typeLabel: "",
        typeCaption: { ...native.caption, rows: 0 },
        ink: nodeInk(type.fill ?? "#fff"),
      },
      header,
      content: {
        x: Math.min(width, rail + pad),
        y: pad,
        width: Math.max(0, width - rail - 2 * pad),
        height: Math.max(0, height - 2 * pad),
      },
      reserved: [header],
    };
  }
  // Reserve the same upper-right controls in every caller. This keeps exported
  // content bounds identical when the interactive view also has a slot toggle.
  const embedded = embeddedNodeAppearance(normalized, width, height, properties, {
    ...options,
    tightHeader: options.populated,
    reservedRight: Math.max(40, options.reservedRight ?? 0),
  });
  if (!embedded) return;
  const { graphic } = embedded;
  // Groups have no embedded-preview footer. Reclaim its line while keeping the
  // same native side insets and lower symbols as the shared embed appearance.
  let left = embedded.content.x,
    top = embedded.content.y;
  let right = width - left,
    bottom = Math.min(height - pad, embedded.footer.y + 2);
  if (graphic.shape === "ellipse") {
    left = Math.max(left, width * 0.16);
    right = Math.min(right, width * 0.84);
    top = Math.max(top, height * 0.16);
    bottom = Math.min(bottom, height * 0.84);
  } else if (graphic.shape === "diamond") {
    left = Math.max(left, width * 0.3);
    right = Math.min(right, width * 0.7);
    top = Math.max(top, height * 0.3);
    bottom = Math.min(bottom, height * 0.7);
  } else if (graphic.shape === "junction") {
    const half = Math.min(width, height) * 0.34;
    left = Math.max(left, width / 2 - half);
    right = Math.min(right, width / 2 + half);
    top = Math.max(top, height / 2 - half);
    bottom = Math.min(bottom, height / 2 + half);
  }
  left = Math.min(width, left);
  right = Math.max(left, right);
  top = Math.min(height, top);
  bottom = Math.max(top, bottom);
  const titleBottom = Math.max(
    captionBottom(graphic.caption),
    captionBottom(graphic.typeCaption),
    ...(graphic.status?.primitives.map(
      (part) => Number(part.attrs.y ?? 0) + Number(part.attrs.height ?? 0),
    ) ?? []),
  );
  const header = { x: 0, y: 0, width, height: Math.min(height, Math.max(pad, titleBottom + pad)) };
  top = Math.max(top, header.height);
  bottom = Math.max(top, bottom);
  if (header.height < height - pad)
    graphic.primitives.push({
      tag: "line",
      part: "group-header-divider",
      outline: false,
      attrs: {
        x1: left,
        y1: header.height,
        x2: right,
        y2: header.height,
        stroke: type.color,
        "stroke-width": 0.85,
        opacity: 0.6,
        "pointer-events": "none",
      },
    });
  const reserved: Bounds[] = [header];
  if (
    graphic.notation === "bpmn" &&
    ["task", "sub-process", "call-activity"].includes(graphic.kind)
  ) {
    reserved.push({ x: 0, y: bottom, width, height: Math.max(0, height - bottom) });
  }
  return {
    graphic,
    header,
    content: {
      x: left,
      y: top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    },
    reserved,
  };
}

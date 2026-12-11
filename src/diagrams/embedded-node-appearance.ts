import { type BpmnCaption, type BpmnPrimitive, bpmnAppearance } from "./bpmn-appearance.js";
import type { Bounds, NodeType, Properties } from "./contracts.js";
import { dfdAppearance } from "./dfd-appearance.js";
import { nodeAppearance } from "./node-appearance.js";
import { nodeBodyPrimitives } from "./node-body.js";
import {
  NODE_STYLE,
  type NodeAppearance,
  type NodeAppearanceOptions,
  nodeInk,
  octagonCut,
} from "./node-style.js";

export interface EmbeddedNodeAppearance {
  graphic: NodeAppearance;
  content: Bounds;
  footer: BpmnCaption;
}

/** Memory and view previews use the working-area surface inside their original node shell. */
export function embeddedContentPanel(bounds: Bounds) {
  const width = Math.max(0, bounds.width),
    height = Math.max(0, bounds.height);
  const radius = Math.min(8, width / 2, height / 2);
  const paddingX = Math.min(8, width / 2),
    paddingY = Math.min(8, height / 2);
  return {
    bounds: { ...bounds, width, height, rx: radius, ry: radius },
    content: {
      x: bounds.x + paddingX,
      y: bounds.y + paddingY,
      width: width - 2 * paddingX,
      height: height - 2 * paddingY,
    },
    fill: "#f8faff",
    ink: NODE_STYLE.ink,
  };
}

/** Use the actual notation outline as a clipping path, without paint or node hit targets. */
export function embeddedNodeClipPrimitives(graphic: NodeAppearance): BpmnPrimitive[] {
  if (graphic.notation === "bpmn" && graphic.kind === "text-annotation") {
    const area = graphic.primitives.find((primitive) => primitive.part === "annotation-hit-area");
    return area
      ? [{ ...area, part: "embed-clip", attrs: { ...area.attrs, fill: "#fff", stroke: "none" } }]
      : [];
  }
  return graphic.primitives
    .filter((primitive) => primitive.outline)
    .map((primitive) => ({
      tag: primitive.tag,
      part: "embed-clip",
      outline: false,
      attrs: {
        ...Object.fromEntries(
          Object.entries(primitive.attrs).filter(([key]) => !key.startsWith("data-")),
        ),
        fill: "#fff",
        stroke: "none",
      },
    }));
}

/** An embed adds an inset body beneath the node's normal notation and upper caption. */
export function embeddedNodeAppearance(
  type: NodeType,
  width: number,
  height: number,
  properties: Readonly<Properties> = {},
  options: NodeAppearanceOptions = {},
): EmbeddedNodeAppearance | undefined {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  const native =
    bpmnAppearance(type, width, height, properties) ??
    dfdAppearance(type, width, height, options.fallbackSystemId);
  const headerHeight = Math.min(64, height * 0.42);
  let graphic = nodeAppearance(type, width, height, properties, { ...options, headerHeight });
  if (native || type.special === "annotation") {
    const shape = type.shape,
      centered = shape === "ellipse" || shape === "diamond";
    const inset = centered
      ? width * 0.26
      : native?.kind === "lane" || native?.kind === "participant"
        ? 34
        : 24;
    const titleY = centered
      ? height * 0.19 + 12
      : shape === "cylinder"
        ? 42
        : native?.kind === "message"
          ? 32
          : 24;
    const bpmn = type.systemId === "bpmn";
    let primitives =
      native?.primitives ??
      nodeBodyPrimitives(type, width, height).map(
        ({ tag, attributes }, index): BpmnPrimitive => ({
          tag,
          part: index ? "fold" : "body",
          outline: index === 0,
          attrs: Object.fromEntries(
            Object.entries(attributes).filter(
              (entry): entry is [string, string | number] => entry[1] !== undefined,
            ),
          ),
        }),
      );
    // Keep the full outline; put large interior gateway/envelope marks in the upper band.
    if (bpmn && (shape === "diamond" || native?.kind === "message")) {
      const upper = bpmnAppearance(
        type,
        width,
        shape === "diamond" ? Math.min(64, height * 0.25) : 28,
        properties,
      )!;
      primitives = [
        ...primitives.filter((primitive) => primitive.outline),
        ...upper.primitives.filter((primitive) => !primitive.outline),
      ];
    }
    graphic = {
      notation: native ? (bpmn ? "bpmn" : "dfd") : "annotation",
      kind: native?.kind ?? "annotation",
      shape,
      primitives,
      ink: nodeInk(type.fill ?? (type.special === "annotation" ? "#fff6d8" : "#fff")),
      caption: {
        placement: "header",
        x: centered ? width / 2 : inset,
        y: titleY,
        width: Math.max(1, width - inset * 2),
        rows: 1,
        fontSize: 12,
        anchor: centered ? "middle" : "start",
      },
      typeLabel: "",
      typeCaption: {
        placement: "header",
        x: 0,
        y: 0,
        width: 1,
        rows: 0,
        fontSize: 10,
        anchor: "start",
      },
    };
  }
  if (!graphic) return;
  const shape = graphic.shape,
    pad = Math.min(8, width * 0.08, height * 0.08);
  const cut = Math.min(16, width / 8, height / 4);
  let left = pad,
    right = pad,
    bottom = pad;
  if (shape === "document") bottom += Math.min(14, height * 0.24);
  else if (shape === "ellipse" || shape === "junction") {
    left += width * 0.15;
    right += width * 0.15;
    bottom += height * 0.15;
  } else if (shape === "diamond") {
    left += width * 0.26;
    right += width * 0.26;
    bottom += height * 0.26;
  } else if (shape === "hexagon" || shape === "parallelogram" || shape === "event") {
    left += cut;
    right += cut;
  } else if (shape === "octagon") {
    left += octagonCut(width, height);
    right = left;
  } else if (shape === "component") left = Math.max(left, 16);
  else if (shape === "cylinder") bottom += Math.min(10, height / 4);
  if (graphic.notation === "bpmn" && ["lane", "participant"].includes(graphic.kind))
    left = Math.max(left, 34);
  if (
    graphic.notation === "bpmn" &&
    ["task", "sub-process", "call-activity"].includes(graphic.kind)
  )
    bottom += 16;
  const captionBottom = (caption: BpmnCaption) =>
    caption.rows < 1
      ? 0
      : caption.y + (caption.rows - 1) * (caption.fontSize + 2) + caption.fontSize * 0.3;
  const headerBottom = Math.max(
    captionBottom(graphic.caption),
    captionBottom(graphic.typeCaption),
    ...(graphic.status?.primitives.map(
      (primitive) => Number(primitive.attrs.y ?? 0) + Number(primitive.attrs.height ?? 0),
    ) ?? []),
  );
  const footerY = Math.max(1, height - bottom - 2);
  const contentY = Math.min(Math.max(pad, headerBottom + 8), Math.max(pad, footerY - 18));
  return {
    graphic,
    content: {
      x: left,
      y: contentY,
      width: Math.max(1, width - left - right),
      height: Math.max(1, footerY - 16 - contentY),
    },
    footer: {
      placement: "inside",
      x: left,
      y: footerY,
      width: Math.max(1, width - left - right),
      rows: 1,
      fontSize: 9,
      anchor: "start",
    },
  };
}

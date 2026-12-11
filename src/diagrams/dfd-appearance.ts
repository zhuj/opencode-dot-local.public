import type { BpmnCaption, BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeType } from "./contracts.js";
import { type DfdTypeIdentity, dfdKind } from "./packs/dfd.js";

type GraphicType = DfdTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
export interface DfdAppearance {
  kind: string;
  primitives: BpmnPrimitive[];
  caption: BpmnCaption;
}

export function dfdNodeSize(
  type: DfdTypeIdentity,
  fallbackSystemId?: string,
): { width: number; height: number } | undefined {
  switch (dfdKind(type, fallbackSystemId)) {
    case "process":
      return { width: 112, height: 112 };
    case "external-entity":
      return { width: 160, height: 64 };
    case "data-store":
      return { width: 180, height: 64 };
  }
}

/** Generic DFD notation, shared by canvas, palette and every view preview. */
export function dfdAppearance(
  type: GraphicType,
  width: number,
  height: number,
  fallbackSystemId?: string,
): DfdAppearance | undefined {
  const kind = dfdKind(type, fallbackSystemId);
  if (!kind || !["process", "external-entity", "data-store"].includes(kind)) return;
  const shell = {
    stroke: type.color ?? "#526578",
    fill: type.fill ?? "#fff",
    "stroke-width": 1.65,
  };
  const primitive: BpmnPrimitive =
    kind === "process"
      ? width === height
        ? {
            tag: "circle",
            part: "process",
            outline: true,
            attrs: { ...shell, cx: width / 2, cy: height / 2, r: width / 2 },
          }
        : {
            tag: "ellipse",
            part: "process",
            outline: true,
            attrs: { ...shell, cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2 },
          }
      : kind === "external-entity"
        ? {
            tag: "rect",
            part: "external-entity",
            outline: true,
            attrs: { ...shell, x: 0, y: 0, width, height },
          }
        : {
            tag: "path",
            part: "data-store",
            outline: true,
            attrs: {
              ...shell,
              d: `M ${width},0 H 0 V ${height} H ${width}`,
              "stroke-linejoin": "round",
            },
          };
  return {
    kind,
    primitives: [primitive],
    caption: {
      placement: "inside",
      x: width / 2,
      y: height / 2 + 4,
      width: Math.max(1, kind === "process" ? width * 0.7 : width - 24),
      rows: Math.max(1, Math.min(kind === "process" ? 4 : 3, Math.floor(height / 20))),
      fontSize: Math.min(12, height * 0.32),
      anchor: "middle",
    },
  };
}

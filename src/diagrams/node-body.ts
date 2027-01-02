import type { NodeType } from "./contracts.js";
import { NODE_STYLE, nodeTint, octagonCut } from "./node-style.js";

export interface NodePrimitive {
  tag: "path" | "polygon" | "rect" | "ellipse" | "circle";
  attributes: Record<string, string | number | undefined>;
}
const svg = (
  tag: NodePrimitive["tag"],
  attributes: NodePrimitive["attributes"],
): NodePrimitive => ({ tag, attributes });

/** The editor thumbnail and MCP SVG renderer share the same notation shell. */
export function nodeBodyPrimitives(type: NodeType, width: number, height: number): NodePrimitive[] {
  const shape = type.special === "view" ? "rounded" : type.shape;
  const fill =
    type.fill ??
    (type.junction === "and"
      ? type.color
      : type.junction === "or"
        ? "#fff"
        : type.special === "annotation"
          ? "#fff6d8"
          : type.special === "view"
            ? "#E4EEFC"
            : nodeTint(type.color));
  const stroke = type.color;
  const detail = { stroke, "stroke-width": NODE_STYLE.outlineWidth, "stroke-linejoin": "round" };
  const shell = {
    fill,
    ...detail,
    "data-preview-shell": "",
    "stroke-dasharray": shape === "group" ? "5 3" : undefined,
  };
  const cut = Math.min(16, width / 8, height / 4);
  const polygon = (points: number[][]) =>
    svg("polygon", { ...shell, points: points.map((point) => point.join(",")).join(" ") });
  if (type.special === "annotation") {
    const fold = Math.min(14, width / 4, height / 3);
    return [
      svg("path", { ...shell, d: `M 0,0 H ${width - fold} L ${width},${fold} V ${height} H 0 Z` }),
      svg("path", {
        d: `M ${width - fold},0 V ${fold} H ${width} Z`,
        fill: "#f3df9a",
        stroke: "#bca869",
        "stroke-width": 1,
      }),
    ];
  }
  switch (shape) {
    case "diamond":
      return [
        polygon([
          [width / 2, 0],
          [width, height / 2],
          [width / 2, height],
          [0, height / 2],
        ]),
      ];
    case "ellipse":
      return [
        svg("ellipse", { ...shell, cx: width / 2, cy: height / 2, rx: width / 2, ry: height / 2 }),
      ];
    case "junction":
      return [
        svg("circle", { ...shell, cx: width / 2, cy: height / 2, r: Math.min(width, height) / 2 }),
      ];
    case "hexagon":
      return [
        polygon([
          [cut, 0],
          [width - cut, 0],
          [width, height / 2],
          [width - cut, height],
          [cut, height],
          [0, height / 2],
        ]),
      ];
    case "octagon": {
      const corner = octagonCut(width, height);
      return [
        polygon([
          [corner, 0],
          [width - corner, 0],
          [width, corner],
          [width, height - corner],
          [width - corner, height],
          [corner, height],
          [0, height - corner],
          [0, corner],
        ]),
      ];
    }
    case "parallelogram":
      return [
        polygon([
          [cut, 0],
          [width, 0],
          [width - cut, height],
          [0, height],
        ]),
      ];
    case "cylinder": {
      const cap = Math.min(10, height / 4);
      return [
        svg("path", {
          ...shell,
          d: `M 0,${cap} A ${width / 2},${cap} 0 0 1 ${width},${cap} L ${width},${height - cap} A ${width / 2},${cap} 0 0 1 0,${height - cap} Z`,
        }),
        svg("path", {
          ...detail,
          fill: "none",
          d: `M 0,${cap} A ${width / 2},${cap} 0 0 0 ${width},${cap}`,
        }),
      ];
    }
    case "document": {
      const wave = Math.min(7, height * 0.12);
      return [
        svg("path", {
          ...shell,
          d: `M 0,0 H ${width} V ${height - wave} C ${width * 0.66},${height - wave * 2} ${width * 0.38},${height} 0,${height - wave} Z`,
        }),
      ];
    }
    case "component":
      return [
        svg("rect", { ...shell, x: 3, y: 0, width: width - 3, height, rx: 2 }),
        svg("rect", { ...detail, fill, x: -2, y: height * 0.31, width: 11, height: 8, rx: 1 }),
        svg("rect", { ...detail, fill, x: -2, y: height * 0.6, width: 11, height: 8, rx: 1 }),
      ];
    case "event":
      return [
        svg("path", {
          ...shell,
          d: `M 0,0 H ${width - cut} L ${width},${height / 2} ${width - cut},${height} H 0 L ${cut},${height / 2} Z`,
        }),
      ];
    case "group": {
      const tab = Math.min(58, width / 2);
      return [
        svg("path", { ...shell, d: `M 0,0 H ${tab} L ${tab + 8},9 H ${width} V ${height} H 0 Z` }),
      ];
    }
    default:
      return [
        svg("rect", {
          ...shell,
          x: 0,
          y: 0,
          width,
          height,
          rx: shape === "rect" ? 0 : Math.min(9, width / 8, height / 5),
        }),
      ];
  }
}

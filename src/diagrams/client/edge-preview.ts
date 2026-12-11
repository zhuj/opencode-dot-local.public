import type { EdgeMarker, EdgeType, Point, Properties } from "../contracts.js";
import {
  EDGE_STROKE_WIDTH,
  edgeAppearance,
  edgeDash,
  MARKER_STROKE_WIDTH,
  markerShape,
} from "../edge-appearance.js";

const svgNamespace = "http://www.w3.org/2000/svg";

function element<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number | undefined>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined) node.setAttribute(key, String(value));
  }
  return node;
}

export function edgePreview(type: EdgeType, properties?: Properties): SVGSVGElement {
  const { color, lineStyle, sourceMarker, targetMarker, directedAssociation } = edgeAppearance(
    type,
    properties,
  );
  const source = { x: 4, y: 12 };
  const target = { x: 60, y: 12 };
  const preview = element("svg", {
    class: "edge-preview",
    viewBox: "0 0 64 24",
    width: 64,
    height: 24,
    "aria-hidden": "true",
    focusable: "false",
    "data-line-style": lineStyle,
  });
  const stroke = { stroke: color, "stroke-linecap": "round", "stroke-linejoin": "round" };
  preview.append(
    element("path", {
      d: `M ${source.x},${source.y} L ${target.x},${target.y}`,
      fill: "none",
      ...stroke,
      "stroke-width": EDGE_STROKE_WIDTH,
      "stroke-dasharray": edgeDash(lineStyle),
    }),
  );
  function appendMarker(marker: EdgeMarker, tip: Point, direction: Point, halfArrow = false): void {
    const geometry = markerShape(marker, color, tip, direction, halfArrow);
    if (!geometry) return;
    const group = element("g", {
      transform: geometry.transform,
      ...stroke,
      "stroke-width": MARKER_STROKE_WIDTH,
      "data-marker": marker,
    });
    group.append(element(geometry.tag, geometry.attributes));
    preview.append(group);
  }
  appendMarker(sourceMarker, source, { x: -1, y: 0 });
  appendMarker(targetMarker, target, { x: 1, y: 0 }, directedAssociation);
  return preview;
}

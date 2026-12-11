import type { EdgeMarker, EdgeType, Point, Properties, Relationship } from "./contracts.js";

export const EDGE_STROKE_WIDTH = 1.75;
export const MARKER_STROKE_WIDTH = 1.55;

export function edgeAppearance(type: EdgeType, properties: Properties = {}) {
  let sourceMarker = type.sourceMarker ?? "none";
  let targetMarker = type.targetMarker ?? "open-arrow";
  const lineStyle = type.lineStyle ?? "solid";
  const localTypeId = type.localTypeId ?? type.id;
  const association = localTypeId === "association" && !!type.properties?.directed;
  const directedAssociation =
    association && (properties.directed ?? type.properties?.directed.default) === true;
  if (localTypeId === "access" && type.properties?.accessMode) {
    const mode = properties.accessMode ?? type.properties.accessMode.default;
    sourceMarker = mode === "read" || mode === "readWrite" ? "open-arrow" : "none";
    targetMarker = mode === "write" || mode === "readWrite" ? "open-arrow" : "none";
  }
  if (association) {
    targetMarker = directedAssociation ? "open-arrow" : "none";
  }
  return {
    sourceMarker,
    targetMarker,
    lineStyle,
    color: type.color ?? "#64748b",
    directedAssociation,
  };
}

export function relationshipStyle(type: EdgeType, relationship: Relationship) {
  const { sourceMarker, targetMarker, lineStyle } = edgeAppearance(type, relationship.properties);
  return { sourceMarker, targetMarker, lineStyle };
}

export function edgeDash(lineStyle: unknown): string | undefined {
  return lineStyle === "dashed" ? "8 5" : lineStyle === "dotted" ? "1.2 4" : undefined;
}

export function markerShape(
  marker: EdgeMarker,
  color: string,
  tip: Point,
  direction: Point,
  halfArrow = false,
) {
  if (marker === "none") return undefined;
  const angle = (Math.atan2(direction.y, direction.x) * 180) / Math.PI;
  const filled = marker === "arrow" || marker.endsWith("-filled");
  const fill = marker === "open-arrow" ? "none" : filled ? color : "#fff";
  const transform = `translate(${tip.x} ${tip.y}) rotate(${angle})`;
  if (marker === "circle" || marker === "circle-filled") {
    return { transform, tag: "circle" as const, attributes: { cx: -4, cy: 0, r: 3.6, fill } };
  }
  const d =
    marker === "diamond" || marker === "diamond-filled"
      ? "M 0,0 -8,-5 -16,0 -8,5 Z"
      : marker === "open-arrow"
        ? halfArrow
          ? "M -9,-4.5 0,0"
          : "M -9,-4.5 0,0 -9,4.5"
        : "M 0,0 -11,-5 -11,5 Z";
  return { transform, tag: "path" as const, attributes: { d, fill } };
}

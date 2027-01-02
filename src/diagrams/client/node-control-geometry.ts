import {
  type Args,
  type GNode,
  GPort,
  GResizeHandle,
  ResizeHandleLocation,
} from "@eclipse-glsp/client";

export interface CircleGeometry {
  cx: number;
  cy: number;
  r: number;
}
export interface ResizeControlGeometry extends CircleGeometry {
  kind: string;
}

export function connectionCandidateGeometry(
  width: number,
  height: number,
  zoom: number,
): CircleGeometry {
  return {
    cx: width / 2,
    cy: height / 2,
    r: Math.min(4, (width * zoom) / 11, (height * zoom) / 11) / zoom,
  };
}

/** The SVG renderer and viewport shortcut must keep controls the same screen size. */
export function resizeControlGeometry(node: GNode, zoom: number): ResizeControlGeometry[] {
  if (
    !node.selected ||
    (node as GNode & { args?: Args }).args?.shape === "junction" ||
    (node as GNode & { args?: Args }).args?.edgeLabelAnchor === true
  )
    return [];
  const bounds = node.bounds;
  const ports = node.children.filter((child): child is GPort => child instanceof GPort);
  return ResizeHandleLocation.ALL.map((kind) => {
    const point = GResizeHandle.getHandlePosition(bounds, kind);
    const local = { x: point.x - bounds.x, y: point.y - bounds.y };
    // Leave a named port reachable when it occupies the resize-handle position.
    const offset = ports.some((port) => {
      const { x, y, width, height } = port.bounds;
      return Math.hypot(local.x - x - width / 2, local.y - y - height / 2) < 8 + 5 / zoom;
    })
      ? 8 + 6 / zoom
      : 0;
    const horizontal = kind.includes("left") ? -1 : kind.includes("right") ? 1 : 0;
    const vertical = kind.includes("top") ? -1 : kind.includes("bottom") ? 1 : 0;
    return {
      kind,
      cx: local.x + horizontal * offset,
      cy: local.y + vertical * offset,
      r: 4.75 / zoom,
    };
  });
}

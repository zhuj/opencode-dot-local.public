import type { Bounds, Point, PortDefinition } from "./contracts.js";
import type { PlacedPort } from "./port-placement.js";

export type PortSide = PortDefinition["side"];
export interface PortTab extends Bounds {
  id: string;
  side: PortSide;
  label: string;
  /** Retained authored offset; compact placement follows the supplied schema order. */
  attachmentOffset: number;
  anchor: Point;
  attachment: Point;
  /** Local tab coordinates, used when crowded labels need a short leader. */
  leader?: Point[];
  crowded: boolean;
}

export const PORT_TAB_FILL = "#d6f5c8";
export const PORT_TAB_INK = "#244530";
export const PORT_TAB_HEIGHT = 18;
export const PORT_TAB_TIP = 7;
export const PORT_TAB_GAP = 3;
export const PORT_TAB_INSET = 8;
const horizontal = (side: PortSide): boolean => side === "left" || side === "right";
const textWidth = (label: string): number =>
  [...label].reduce(
    (width, char) =>
      width +
      (/[^\u0000-\u02ff]/u.test(char)
        ? 11
        : /[ilI.,'` ]/.test(char)
          ? 3.5
          : /[MW@]/.test(char)
            ? 9
            : 6.1),
    0,
  );

export function portTabLabel(label: string): string {
  const text = label.replace(/\s+/g, " ").trim();
  if (textWidth(text) <= 144) return text;
  let result = "";
  for (const char of text) {
    if (textWidth(`${result + char}…`) > 144) break;
    result += char;
  }
  return `${result}…`;
}

export function portTabSize(label: string, side: PortSide): { width: number; height: number } {
  return {
    width: Math.max(
      72,
      Math.ceil(textWidth(portTabLabel(label)) + 24 + (horizontal(side) ? PORT_TAB_TIP : 0)),
    ),
    height: PORT_TAB_HEIGHT + (horizontal(side) ? 0 : PORT_TAB_TIP),
  };
}

export function portOutward(side: PortSide): Point {
  return side === "left"
    ? { x: -1, y: 0 }
    : side === "right"
      ? { x: 1, y: 0 }
      : side === "top"
        ? { x: 0, y: -1 }
        : { x: 0, y: 1 };
}

/** Exact connection point at the exposed, flat end of the tab. */
export function portOuterAnchor(bounds: Bounds, side: PortSide): Point {
  return {
    x:
      side === "left"
        ? bounds.x
        : side === "right"
          ? bounds.x + bounds.width
          : bounds.x + bounds.width / 2,
    y:
      side === "top"
        ? bounds.y
        : side === "bottom"
          ? bounds.y + bounds.height
          : bounds.y + bounds.height / 2,
  };
}

export function portTabShape(side: PortSide, width: number, height: number): string {
  const tip = PORT_TAB_TIP;
  const points =
    side === "left"
      ? [
          [0, 0],
          [width - tip, 0],
          [width, height / 2],
          [width - tip, height],
          [0, height],
        ]
      : side === "right"
        ? [
            [tip, 0],
            [width, 0],
            [width, height],
            [tip, height],
            [0, height / 2],
          ]
        : side === "top"
          ? [
              [0, 0],
              [width, 0],
              [width, height - tip],
              [width / 2 + tip, height - tip],
              [width / 2, height],
              [width / 2 - tip, height - tip],
              [0, height - tip],
            ]
          : [
              [0, tip],
              [width / 2 - tip, tip],
              [width / 2, 0],
              [width / 2 + tip, tip],
              [width, tip],
              [width, height],
              [0, height],
            ];
  return points.map((point) => point.join(",")).join(" ");
}

export function portTabTextPosition(side: PortSide, width: number, height: number): Point {
  return {
    x: width / 2 + (side === "left" ? -PORT_TAB_TIP / 2 : side === "right" ? PORT_TAB_TIP / 2 : 0),
    y: height / 2 + (side === "top" ? -PORT_TAB_TIP / 2 : side === "bottom" ? PORT_TAB_TIP / 2 : 0),
  };
}

/**
 * Shared presentation geometry for the server graph, live canvas, thumbnails,
 * resizing and layout envelopes. Pack each side at a fixed inset and gap rather
 * than stretching it with the body. Input ports retain their schema order;
 * overflow alone needs leaders. Body bounds and source definitions are unchanged.
 */
export function portTabs(
  ports: readonly PlacedPort[] | undefined,
  size: { width: number; height: number },
): PortTab[] {
  if (!ports?.length) return [];
  const result = new Map<string, PortTab>();
  for (const side of ["left", "right", "top", "bottom"] as const) {
    const siblings = ports.filter((port) => port.side === side);
    const span = horizontal(side) ? size.height : size.width;
    const items = siblings.map((port, index) => {
      const dimensions = portTabSize(port.label, side);
      const offset = port.offset ?? (index + 1) / (siblings.length + 1);
      const half = (horizontal(side) ? dimensions.height : dimensions.width) / 2;
      return { port, ...dimensions, offset, half };
    });
    let position = PORT_TAB_INSET;
    for (const item of items) {
      const { port, width, height, half, offset } = item;
      const center = port.layoutOffset === undefined ? position + half : span * port.layoutOffset;
      position = Math.max(position, center + half + PORT_TAB_GAP);
      const attachmentPosition = Math.min(span, center);
      const x =
        side === "left"
          ? PORT_TAB_TIP - width
          : side === "right"
            ? size.width - PORT_TAB_TIP
            : center - width / 2;
      const y =
        side === "top"
          ? PORT_TAB_TIP - height
          : side === "bottom"
            ? size.height - PORT_TAB_TIP
            : center - height / 2;
      const bounds = { x, y, width, height };
      const attachment = {
        x: side === "left" ? 0 : side === "right" ? size.width : attachmentPosition,
        y: side === "top" ? 0 : side === "bottom" ? size.height : attachmentPosition,
      };
      const tip = {
        x: side === "left" ? width : side === "right" ? 0 : width / 2,
        y: side === "top" ? height : side === "bottom" ? 0 : height / 2,
      };
      const crowded = Math.abs(center - attachmentPosition) > 0.01;
      const localAttachment = { x: attachment.x - x, y: attachment.y - y };
      const corner = horizontal(side)
        ? { x: tip.x, y: localAttachment.y }
        : { x: localAttachment.x, y: tip.y };
      result.set(port.id, {
        ...bounds,
        id: port.id,
        side,
        label: portTabLabel(port.label),
        attachmentOffset: offset,
        anchor: portOuterAnchor(bounds, side),
        attachment,
        crowded,
        ...(crowded ? { leader: [localAttachment, corner, tip] } : {}),
      });
    }
  }
  return ports.flatMap((port) => {
    const tab = result.get(port.id);
    return tab ? [tab] : [];
  });
}

/** Absolute union used by auto-layout, fit, previews and collision checks. */
export function nodePortBounds(node: Bounds, ports?: readonly PortDefinition[]): Bounds {
  let left = 0,
    top = 0,
    right = node.width,
    bottom = node.height;
  for (const tab of portTabs(ports, node)) {
    left = Math.min(left, tab.x);
    top = Math.min(top, tab.y);
    right = Math.max(right, tab.x + tab.width);
    bottom = Math.max(bottom, tab.y + tab.height);
  }
  return { x: node.x + left, y: node.y + top, width: right - left, height: bottom - top };
}

/** Stable collision envelope while connected edges move or tabs change sides. */
export function nodePortLayoutBounds(node: Bounds, ports?: readonly PlacedPort[]): Bounds {
  const left = nodePortBounds(
    node,
    ports?.map((port) => ({ ...port, side: "left" })),
  );
  const right = nodePortBounds(
    node,
    ports?.map((port) => ({ ...port, side: "right" })),
  );
  // Legacy source side/offset fields never chose the displayed layout. Only
  // resolved view overrides add a top/bottom or fixed-position envelope.
  const current = ports?.some(
    (port) => port.layoutSide !== undefined || port.layoutOffset !== undefined,
  )
    ? nodePortBounds(node, ports)
    : node;
  const x = Math.min(left.x, right.x, current.x),
    y = Math.min(left.y, right.y, current.y);
  return {
    x,
    y,
    width: Math.max(left.x + left.width, right.x + right.width, current.x + current.width) - x,
    height: Math.max(left.y + left.height, right.y + right.height, current.y + current.height) - y,
  };
}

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
export declare const PORT_TAB_FILL = "#d6f5c8";
export declare const PORT_TAB_INK = "#244530";
export declare const PORT_TAB_HEIGHT = 18;
export declare const PORT_TAB_TIP = 7;
export declare const PORT_TAB_GAP = 3;
export declare const PORT_TAB_INSET = 8;
export declare function portTabLabel(label: string): string;
export declare function portTabSize(label: string, side: PortSide): {
    width: number;
    height: number;
};
export declare function portOutward(side: PortSide): Point;
/** Exact connection point at the exposed, flat end of the tab. */
export declare function portOuterAnchor(bounds: Bounds, side: PortSide): Point;
export declare function portTabShape(side: PortSide, width: number, height: number): string;
export declare function portTabTextPosition(side: PortSide, width: number, height: number): Point;
/**
 * Shared presentation geometry for the server graph, live canvas, thumbnails,
 * resizing and layout envelopes. Pack each side at a fixed inset and gap rather
 * than stretching it with the body. Input ports retain their schema order;
 * overflow alone needs leaders. Body bounds and source definitions are unchanged.
 */
export declare function portTabs(ports: readonly PlacedPort[] | undefined, size: {
    width: number;
    height: number;
}): PortTab[];
/** Absolute union used by auto-layout, fit, previews and collision checks. */
export declare function nodePortBounds(node: Bounds, ports?: readonly PortDefinition[]): Bounds;
/** Stable collision envelope while connected edges move or tabs change sides. */
export declare function nodePortLayoutBounds(node: Bounds, ports?: readonly PlacedPort[]): Bounds;

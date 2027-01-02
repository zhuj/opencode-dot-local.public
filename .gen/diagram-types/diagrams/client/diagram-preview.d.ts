import type { EdgeType, ModelDocument, NodeType, Profile, Properties, ViewProjection } from "../contracts.js";
import { type EdgeCaption } from "../edge-labels.js";
import { type PortSide } from "../port-geometry.js";
import { type PreviewFocus } from "./preview-neighborhood.js";
import { type RouteSegment } from "./routing.js";
type Endpoint = {
    label: string;
    type?: NodeType;
    properties?: Properties;
    instanceId?: string;
    fallbackSystemId?: string;
    reservedRight?: number;
    groupFrame?: boolean;
    populated?: boolean;
};
type Highlight = "object" | "related";
export declare function renderPreviewEdge(segments: RouteSegment[], type: EdgeType, properties?: Properties, highlight?: Highlight, label?: string, ports?: {
    source?: PortSide;
    target?: PortSide;
}, placement?: EdgeCaption, showCaption?: boolean): SVGGElement;
export declare function nodePreview(type: NodeType, fallbackSystemId?: string): SVGSVGElement;
/** Small glyph used in the palette row itself. */
export declare function bpmnPaletteGlyph(type: NodeType, fallbackSystemId?: string): SVGSVGElement | undefined;
export declare function dfdPaletteGlyph(type: NodeType, fallbackSystemId?: string): SVGSVGElement | undefined;
/** Every palette uses the same shell and symbol as its canvas node. */
export declare function nodePaletteGlyph(type: NodeType, fallbackSystemId?: string): SVGSVGElement | undefined;
export declare function structreePaletteGlyph(type: NodeType): SVGSVGElement | undefined;
export declare function relationshipPreview(type: EdgeType, source: Endpoint, target: Endpoint, properties?: Properties): SVGSVGElement;
export declare function viewPreview(model: ModelDocument, profile: Profile, target: string | ViewProjection, focus?: PreviewFocus, limits?: {
    nodeLimit?: number;
    edgeLimit?: number;
}, filtered?: boolean, options?: {
    showConnectionCaptions?: boolean;
}): HTMLElement;
export {};

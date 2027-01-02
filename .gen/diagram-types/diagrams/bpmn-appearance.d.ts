import type { NodeType, Properties } from "./contracts.js";
export interface BpmnTypeIdentity {
    id?: string;
    systemId?: string;
    localTypeId?: string;
}
type GraphicType = BpmnTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
type PrimitiveTag = "circle" | "ellipse" | "line" | "path" | "polygon" | "polyline" | "rect" | "g" | "svg" | "defs" | "mask" | "text";
type Attributes = Record<string, string | number>;
export interface BpmnPrimitive {
    tag: PrimitiveTag;
    part: string;
    outline: boolean;
    attrs: Attributes;
    /** Trusted, generated notation geometry; never arbitrary user SVG. */
    children?: BpmnPrimitive[];
    /** Plain text only; consumers escape it through their normal text API. */
    text?: string;
}
export interface BpmnCaption {
    placement: "outside" | "inside" | "rail" | "note" | "header";
    x: number;
    y: number;
    width: number;
    rows: number;
    fontSize: number;
    anchor: "middle" | "start";
    transform?: string;
}
export interface BpmnAppearance {
    kind: string;
    primitives: BpmnPrimitive[];
    caption: BpmnCaption;
}
export declare function bpmnKind(type: BpmnTypeIdentity): string | undefined;
export declare function bpmnNodeSize(type: BpmnTypeIdentity): {
    width: number;
    height: number;
} | undefined;
/** SVG geometry is shared by the GLSP canvas, palette and usage previews. */
export declare function bpmnAppearance(type: GraphicType, width: number, height: number, properties?: Properties): BpmnAppearance | undefined;
export declare function bpmnCaptionText(label: string, properties: Properties, caption: BpmnCaption): string;
export declare function bpmnCaptionLines(text: string, caption: BpmnCaption): {
    text: string;
    y: number;
}[];
export {};

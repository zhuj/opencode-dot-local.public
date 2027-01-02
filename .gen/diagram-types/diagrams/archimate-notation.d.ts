import { ARCHIMATE_TYPES, type ArchimateTypeDefinition } from "./archimate-glyphs.js";
import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType } from "./contracts.js";
export interface ArchimateTypeIdentity {
    id?: string;
    systemId?: string;
    localTypeId?: string;
    systemVersion?: string;
}
export type ArchimateKind = keyof typeof ARCHIMATE_TYPES;
export type ArchimateFamily = ArchimateTypeDefinition["family"];
type GraphicType = ArchimateTypeIdentity & Partial<Pick<NodeType, "shape" | "color" | "fill" | "icon">>;
export declare const ARCHIMATE_FAMILIES: Readonly<{
    Common: Readonly<{
        fill: "#EEEAE2";
        color: "#706858";
    }>;
    Business: Readonly<{
        fill: "#FFF7D6";
        color: "#8B742C";
    }>;
    Application: Readonly<{
        fill: "#DDF5F5";
        color: "#2D7880";
    }>;
    Technology: Readonly<{
        fill: "#E0F1DA";
        color: "#527745";
    }>;
    Strategy: Readonly<{
        fill: "#F5E6C8";
        color: "#8B6D3D";
    }>;
    Motivation: Readonly<{
        fill: "#E7E7FA";
        color: "#6B61A0";
    }>;
    "Implementation and Migration": Readonly<{
        fill: "#FBE5E5";
        color: "#9A5F63";
    }>;
}>;
/** Common names such as Process or Service never establish notation ownership. */
export declare function archimateKind(type: ArchimateTypeIdentity, fallbackSystemId?: string): ArchimateKind | undefined;
export interface ArchimateTypeStyle {
    shape: NodeShape;
    color: string;
    fill: string;
    icon?: string;
    family: ArchimateFamily;
    typeLabel: string;
}
/** Defaults describe the notation; an authored visual override remains authoritative. */
export declare function archimateTypeStyle(type: GraphicType, fallbackSystemId?: string): ArchimateTypeStyle | undefined;
export interface ArchimateGlyphOptions {
    /** Glyph center in the caller's coordinate space. */
    x: number;
    y: number;
    size: number;
    color: string;
    /** Unique within the rendered document, including its preview/palette surface. */
    instanceId: string;
}
/** Typed, pinned source primitives only: no raw SVG parsing or remote image loads. */
export declare function archimateGlyph(kind: ArchimateKind, options: ArchimateGlyphOptions): BpmnPrimitive[];
export {};

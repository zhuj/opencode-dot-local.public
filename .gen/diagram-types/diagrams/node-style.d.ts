import { type BpmnCaption, type BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType } from "./contracts.js";
/** Shared visual finish. Notation-specific geometry and meaning remain authoritative. */
export declare const NODE_STYLE: Readonly<{
    ink: "#172B4D";
    lightInk: "#F8FAFC";
    fill: "#E8EDF4";
    color: "#52657C";
    outlineWidth: 1.65;
    detailWidth: 1.5;
    titleSize: 12;
    typeSize: 10;
    selection: "#2765D5";
    selectionGap: "#F7FAFF";
}>;
export declare const ANNOTATION_BASELINE_STEP = 21;
/** Use the rendered row count, not the maximum number of rows allowed. */
export declare function packedTitleRows(text: string, width: number, fontSize: number, rows: number): number;
export declare function packedCaptionGap(minimum: number, typeFont: number, availableGap: number): number;
/** Shared, restrained families for the application's own (non-standard) notations. */
export declare const NODE_FAMILIES: Readonly<{
    scope: Readonly<{
        fill: "#E8EDF4";
        color: "#52657C";
    }>;
    direction: Readonly<{
        fill: "#FFF0CB";
        color: "#947016";
    }>;
    work: Readonly<{
        fill: "#E4EEFC";
        color: "#466DAB";
    }>;
    systems: Readonly<{
        fill: "#DEF1EF";
        color: "#357C77";
    }>;
    coordination: Readonly<{
        fill: "#F0E7F8";
        color: "#79529A";
    }>;
    discovery: Readonly<{
        fill: "#FBE8DC";
        color: "#A15E37";
    }>;
    assurance: Readonly<{
        fill: "#E5F0DF";
        color: "#557942";
    }>;
}>;
export interface NodeAppearanceOptions {
    reservedRight?: number;
    reservedBottom?: number;
    /** Keep captions and their glyph in an upper band while retaining the full shell. */
    headerHeight?: number;
    /** Pack the upper captions around their text instead of centering in the full band. */
    tightHeader?: boolean;
    title?: string;
    compact?: boolean;
    /** Stable occurrence/palette identity, used to namespace native SVG masks. */
    instanceId?: string;
    fallbackSystemId?: string;
    /** Only an authored value may be supplied here. */
    status?: string;
}
export interface NodeStatusAppearance {
    label: string;
    caption: BpmnCaption;
    primitives: BpmnPrimitive[];
    ink: string;
}
export interface NodeAppearance {
    notation: "general" | "structree" | "safe" | "archimate" | "bpmn" | "dfd" | "annotation";
    kind: string;
    family?: string;
    shape: NodeShape;
    primitives: BpmnPrimitive[];
    caption: BpmnCaption;
    typeCaption: BpmnCaption;
    typeLabel: string;
    ink: string;
    status?: NodeStatusAppearance;
}
export interface NodeGlyphPosition {
    x: number;
    y: number;
    size: number;
    color: string;
    instanceId?: string;
}
export interface NodeStyleIdentity {
    id?: string;
    systemId?: string;
    systemVersion?: string;
    localTypeId?: string;
    sourceKind?: "dot-local";
}
export declare function nodeLuminance(color: string): number | undefined;
export declare function nodeInk(fill: string): string;
export declare function nodeGlyphInk(color: string, fill: string): string;
/** Only a missing fill is tinted. Explicit white, transparent and dark fills survive. */
export declare function nodeTint(color: string): string;
export declare function nodeColors(type: Partial<Pick<NodeType, "color" | "fill">>, defaults?: {
    color: string;
    fill: string;
}): {
    color: string;
    fill: string;
    ink: string;
    glyphInk: string;
};
export declare const octagonCut: (width: number, height: number) => number;
/** One caption/status layout for general and domain-specific decorated nodes. */
export declare function nodeContentLayout(type: {
    shape: NodeShape;
    typeLabel: string;
    fill: string;
    color: string;
}, width: number, height: number, options?: NodeAppearanceOptions, glyphPosition?: "leading" | "top-right" | "none"): Pick<NodeAppearance, "caption" | "typeCaption" | "typeLabel" | "ink" | "status"> & {
    glyph: NodeGlyphPosition;
};

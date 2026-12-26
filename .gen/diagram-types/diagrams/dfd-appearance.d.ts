import type { BpmnCaption, BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeType } from "./contracts.js";
import { type DfdTypeIdentity } from "./packs/dfd.js";
type GraphicType = DfdTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
export interface DfdAppearance {
    kind: string;
    primitives: BpmnPrimitive[];
    caption: BpmnCaption;
}
export declare function dfdNodeSize(type: DfdTypeIdentity, fallbackSystemId?: string): {
    width: number;
    height: number;
} | undefined;
/** Generic DFD notation, shared by canvas, palette and every view preview. */
export declare function dfdAppearance(type: GraphicType, width: number, height: number, fallbackSystemId?: string): DfdAppearance | undefined;
export {};

import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeGlyphPosition, NodeStyleIdentity } from "./node-style.js";
export declare function defaultNodeGlyph(type: NodeStyleIdentity, fallbackSystemId?: string): string;
export declare function nodeGlyph(icon: string, position: NodeGlyphPosition): BpmnPrimitive[];

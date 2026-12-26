import { type BpmnCaption, type BpmnPrimitive } from "./bpmn-appearance.js";
import type { Bounds, NodeType, Properties } from "./contracts.js";
import { type NodeAppearance, type NodeAppearanceOptions } from "./node-style.js";
export interface EmbeddedNodeAppearance {
    graphic: NodeAppearance;
    content: Bounds;
    footer: BpmnCaption;
}
/** Memory and view previews use the working-area surface inside their original node shell. */
export declare function embeddedContentPanel(bounds: Bounds): {
    bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
        rx: number;
        ry: number;
    };
    content: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    fill: string;
    ink: "#172B4D";
};
/** Use the actual notation outline as a clipping path, without paint or node hit targets. */
export declare function embeddedNodeClipPrimitives(graphic: NodeAppearance): BpmnPrimitive[];
/** An embed adds an inset body beneath the node's normal notation and upper caption. */
export declare function embeddedNodeAppearance(type: NodeType, width: number, height: number, properties?: Readonly<Properties>, options?: NodeAppearanceOptions): EmbeddedNodeAppearance | undefined;

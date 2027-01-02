import type { NodeType } from "./contracts.js";
export interface NodePrimitive {
    tag: "path" | "polygon" | "rect" | "ellipse" | "circle";
    attributes: Record<string, string | number | undefined>;
}
/** The editor thumbnail and MCP SVG renderer share the same notation shell. */
export declare function nodeBodyPrimitives(type: NodeType, width: number, height: number): NodePrimitive[];

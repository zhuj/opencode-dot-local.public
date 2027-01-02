import type { NodeType, Properties } from "./contracts.js";
import { type NodeAppearance, type NodeAppearanceOptions } from "./node-style.js";
/** The canvas, palette, thumbnails and exported SVG consume this same geometry. */
export declare function nodeAppearance(type: NodeType, width: number, height: number, properties?: Readonly<Properties>, options?: NodeAppearanceOptions): NodeAppearance | undefined;

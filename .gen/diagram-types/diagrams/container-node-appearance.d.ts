import type { Bounds, NodeType, Properties } from "./contracts.js";
import { type NodeAppearance, type NodeAppearanceOptions } from "./node-style.js";
export interface ContainerNodeAppearance {
    graphic: NodeAppearance;
    /** Local coordinates of the title band, or the native pool/lane title rail. */
    header: Bounds;
    /** A conservative rectangle inside the native shell, clear of its title and symbols. */
    content: Bounds;
    /** Local regions that a descendant connection must not cross. Includes the header. */
    reserved: Bounds[];
}
/** Expanded groups retain their own notation; only their caption and glyph use the upper band. */
export declare function containerNodeAppearance(type: NodeType, width: number, height: number, properties?: Readonly<Properties>, options?: NodeAppearanceOptions & {
    populated?: boolean;
}): ContainerNodeAppearance | undefined;

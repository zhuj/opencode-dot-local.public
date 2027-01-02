import { type Bounds } from "../../../contracts.js";
import { type LayoutGroups } from "../../../layout-groups.js";
import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
/** Only renderer-supported membership may become implicit. Reject ambiguous
 * appearance pairing rather than nesting under an arbitrary copy of an owner. */
export declare function selectionTiles(context: TypedLayoutContext, ids: string[], capabilities: boolean): {
    bounds: {
        [k: string]: Bounds;
    };
    children: Map<string, string[]>;
};
/** A fix may introduce an enclosure only for the recorded, selected children. */
export declare function checkEnclosures(before: LayoutGroups, after: LayoutGroups, plan: {
    nodes: Readonly<Record<string, Bounds>>;
    selected: ReadonlySet<string>;
    nested?: ReadonlyMap<string, string[]>;
}): void;
export declare function containerBounds(view: TypedLayoutContext["view"], groups: LayoutGroups, options: {
    ids: string[];
    fit: boolean;
}): {
    [k: string]: Bounds;
};

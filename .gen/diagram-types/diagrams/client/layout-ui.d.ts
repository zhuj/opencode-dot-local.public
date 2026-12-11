import { type ModelSnapshot, type Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { ForceLayoutOptions } from "../force-layout.js";
import { type LayoutOptions } from "../layout.js";
import { type RoutingStrategy } from "../layout-routing-strategy.js";
import type { SchematicLayoutOptions } from "../schematic-layout.js";
import "./layout-ui.css";
export interface LayoutDialogInitial {
    algorithm?: LayoutOptions["algorithm"] | "schematic";
    operation?: SchematicLayoutOptions["operation"];
    crossingPolicy?: SchematicLayoutOptions["crossingPolicy"];
    routingStrategy?: RoutingStrategy;
    preserveGroups?: boolean;
    scope?: "all" | "selection";
    preset?: "hierarchy" | "flow" | "route" | "advanced";
    useSelectionAsRoots?: boolean;
    live?: boolean;
}
/** A caller may withdraw a pending launch while settings and edits are being saved. */
export interface LayoutDialogLaunch {
    isCurrent(): boolean;
    beforeOpen?(): void;
}
interface LayoutContext {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    selection: string[];
    filtered?: boolean;
    /** Visible occurrence IDs, including context nodes, when a temporary filter is active. */
    visibleNodeIds?: readonly string[];
    initial?: LayoutDialogInitial;
    isCurrent(): boolean;
    apply(options: FiniteLayoutOptions): Promise<void> | void;
    startLive?(options?: Partial<ForceLayoutOptions>): Promise<void> | void;
    report(error: unknown): void;
}
export declare function openLayoutDialog(ctx: LayoutContext): Promise<void>;
export {};

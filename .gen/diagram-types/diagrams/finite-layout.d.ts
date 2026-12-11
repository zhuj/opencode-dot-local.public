import type { ModelDocument, Profile } from "./contracts.js";
import { type LayoutOptions, type LayoutPlan } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { type LayoutRoutingSelection } from "./layout-routing-strategy.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "./schematic-layout.js";
import type { TypedLayoutOptions } from "./typed-layout/contracts.js";
import type { TypedLayoutRuntime } from "./typed-layout/execution.js";
export type FiniteLayoutOptions = (LayoutOptions | TypedLayoutOptions | (SchematicLayoutOptions & {
    algorithm?: "schematic";
})) & LayoutRoutingSelection & {
    /** Keep existing enclosing group frames and membership while arranging their contents. */
    preserveGroups?: boolean;
};
/** Both bounded planners publish only complete plans through the same worker channel. */
export interface FiniteLayoutRuntime extends Omit<TypedLayoutRuntime, "checkpoint"> {
    checkpoint?(plan: LayoutPlan): void;
}
export declare function isSchematicLayout(options: FiniteLayoutOptions): options is SchematicLayoutOptions & LayoutRoutingSelection & {
    algorithm?: "schematic";
    preserveGroups?: boolean;
};
export declare function planFiniteLayout(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: TypedLayoutRuntime): Promise<SchematicLayoutPlan>;
export declare function planFiniteLayout(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions | TypedLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: TypedLayoutRuntime): Promise<SchematicLayoutPlan>;
export declare function planFiniteLayout(document: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: FiniteLayoutRuntime): Promise<LayoutPlan>;

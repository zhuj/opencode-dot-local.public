import type { ModelDocument, Profile } from "./contracts.js";
import { type FiniteLayoutOptions, type FiniteLayoutRuntime } from "./finite-layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { type SchematicLayoutPlan } from "./schematic-layout.js";
/** Arrange with the selected algorithm, then route and verify that exact arrangement. */
export declare function planBalancedAutoLayout(document: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: FiniteLayoutRuntime): Promise<SchematicLayoutPlan>;

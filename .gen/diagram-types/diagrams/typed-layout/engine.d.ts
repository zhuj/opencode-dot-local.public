import { type ModelDocument, type Profile } from "../contracts.js";
import type { LayoutProgressReporter } from "../layout-progress.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import type { TypedLayoutCell, TypedLayoutOptions } from "./contracts.js";
import { type TypedLayoutRuntime } from "./execution.js";
export declare const MIN_TYPED_LAYOUT_SPACING = 24;
export declare const MAX_TYPED_LAYOUT_SPACING = 400;
export { typedLayoutContext } from "./context.js";
/** Rotate logical cells before measuring them: text and node bodies never rotate. */
export declare function oriented(cells: readonly TypedLayoutCell[], natural: TypedLayoutOptions["direction"], direction: TypedLayoutOptions["direction"]): TypedLayoutCell[];
/** Initial semantic placement → route → verify/post-process → accept/continue, within five seconds. */
export declare function planTypedViewLayout(document: ModelDocument, profile: Profile, viewId: string, options: TypedLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: TypedLayoutRuntime): Promise<SchematicLayoutPlan>;

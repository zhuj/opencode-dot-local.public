import { type ModelDocument, type Profile } from "../contracts.js";
import type { LayoutProgressReporter } from "../layout-progress.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import type { TypedLayoutContext, TypedLayoutOptions } from "./contracts.js";
import { type TypedLayoutRuntime } from "./execution.js";
export declare const MIN_TYPED_LAYOUT_SPACING = 24;
export declare const MAX_TYPED_LAYOUT_SPACING = 400;
export declare function typedLayoutContext(document: ModelDocument, profile: Profile, viewId: string): TypedLayoutContext;
/** Initial semantic placement → route → verify/post-process → accept/continue, within five seconds. */
export declare function planTypedViewLayout(document: ModelDocument, profile: Profile, viewId: string, options: TypedLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: TypedLayoutRuntime): Promise<SchematicLayoutPlan>;

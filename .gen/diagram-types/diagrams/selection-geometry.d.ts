import { type Bounds } from "./contracts.js";
import type { TypedLayoutContext } from "./typed-layout/contracts.js";
export declare function selectionGeometry(context: TypedLayoutContext, ids: readonly string[], action: "size-peers" | "align-domains" | "straighten-path"): Record<string, Bounds>;

import type { DiagramView } from "../contracts.js";
/** An arbitrary jq program can inspect revision and clock indirectly; no dependency is guessed from text. */
export declare function hasOpaqueViewQuery(view: DiagramView): boolean;

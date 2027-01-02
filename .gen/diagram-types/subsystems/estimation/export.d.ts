import type { EstimationExport } from "./model.ts";
/** Pure serialization for clients and servers. Both formats carry the same versioned document. */
export declare function serializeEstimationExport(document: EstimationExport, format: "json" | "yaml"): string;

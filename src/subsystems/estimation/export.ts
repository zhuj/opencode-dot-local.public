import { stringify } from "yaml";
import type { EstimationExport } from "./model.ts";

/** Pure serialization for clients and servers. Both formats carry the same versioned document. */
export function serializeEstimationExport(
  document: EstimationExport,
  format: "json" | "yaml",
): string {
  if (format === "json") return `${JSON.stringify(document, null, 2)}\n`;
  if (format === "yaml") return stringify(document, { aliasDuplicateObjects: false, lineWidth: 0 });
  throw new Error("Unsupported estimation export format.");
}

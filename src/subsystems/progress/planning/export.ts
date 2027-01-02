import { stringify } from "yaml";
import type { buildPlanningExport } from "./model.ts";
export function serializePlanningExport(
  value: ReturnType<typeof buildPlanningExport>,
  format: "json" | "yaml",
): string {
  return format === "yaml"
    ? stringify(value, { lineWidth: 0, aliasDuplicateObjects: false })
    : `${JSON.stringify(value, null, 2)}\n`;
}

import type { buildPlanningExport } from "./model.ts";
export declare function serializePlanningExport(value: ReturnType<typeof buildPlanningExport>, format: "json" | "yaml"): string;

import type { PropertySpec } from "../../base/notation.ts";

export const safeText = (label: string, description: string): PropertySpec => ({
  type: "string",
  label,
  description,
});
export const safeNumber = (label: string, description: string): PropertySpec => ({
  type: "number",
  label,
  description,
});
export const safeSelect = (
  label: string,
  options: string[],
  description: string,
): PropertySpec => ({
  type: "enum",
  label,
  options,
  description,
});

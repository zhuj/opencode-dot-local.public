import type { PropertySpec } from "../../base/notation.ts";

export const string = (label: string): PropertySpec => ({ type: "string", label });
export const number = (label: string): PropertySpec => ({ type: "number", label });
export const boolean = (label: string): PropertySpec => ({ type: "boolean", label });
export const select = (label: string, options: string[], initial?: string): PropertySpec => ({
  type: "enum",
  label,
  options,
  ...(initial === undefined ? {} : { default: initial }),
});

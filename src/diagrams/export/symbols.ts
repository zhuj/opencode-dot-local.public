import { sha256Hex } from "../sha256.js";

/** Hash the entire typed identity; labels, iteration order, and punctuation never determine identity. */
export function exportSymbol(modelId: string, kind: string, id: string, occurrenceId = ""): string {
  return `n${sha256Hex(new TextEncoder().encode(JSON.stringify([modelId, kind, id, occurrenceId]))).slice(0, 32)}`;
}
export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const byteLength = (text: string): number => new TextEncoder().encode(text).length;
/** Mermaid entity escapes, not raw HTML; escape delimiters before grammar-specific interpolation. */
export function labelText(value: unknown): string {
  return String(value ?? "")
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .replace(/[&#"<>`\\[\]{}|;:()]/g, (value) => `#${value.codePointAt(0)};`);
}
export function quoted(value: unknown): string {
  return `"${labelText(value)}"`;
}
/** Identifier-only positions (ER members and class signatures) cannot accept quoted free text. */
export function identifierText(value: string): string {
  return `v_${value.replace(/[^\p{L}\p{N}_]/gu, "_") || "unnamed"}`;
}
export const textLine = (value: unknown) => labelText(value).replace(/\r?\n/g, " ");
export const jsonText = (value: unknown) =>
  `${JSON.stringify(
    value,
    (_key, item) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.keys(item)
              .sort(compare)
              .map((key) => [key, item[key]]),
          )
        : item,
    2,
  )}\n`;

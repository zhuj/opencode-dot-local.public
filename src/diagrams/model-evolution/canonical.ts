import { createHash } from "node:crypto";
import { DomainError } from "../contracts.js";

export function canonical(value: unknown): string {
  const normalize = (input: unknown, depth: number): unknown => {
    if (depth > 64)
      throw new DomainError(
        "EVOLUTION_VALUE_LIMIT",
        "Model evolution data exceeds the nesting limit.",
        [],
        413,
      );
    if (input === null || typeof input === "string" || typeof input === "boolean") return input;
    if (typeof input === "number" && Number.isFinite(input)) return input;
    if (Array.isArray(input)) return input.map((item) => normalize(item, depth + 1));
    if (input && typeof input === "object")
      return Object.fromEntries(
        Object.keys(input)
          .sort()
          .filter((key) => Reflect.get(input, key) !== undefined)
          .map((key) => [key, normalize(Reflect.get(input, key), depth + 1)]),
      );
    throw new DomainError(
      "EVOLUTION_VALUE_INVALID",
      "Model evolution data must be finite JSON values.",
      [],
      422,
    );
  };
  return JSON.stringify(normalize(value, 0));
}
export const digest = (value: unknown): string =>
  createHash("sha256").update(canonical(value)).digest("hex");
export const equal = (a: unknown, b: unknown): boolean =>
  a === undefined || b === undefined ? a === b : canonical(a) === canonical(b);
export function artifactChecksum(value: object): string {
  const { checksum: _checksum, ...data } = value as { checksum?: string };
  return digest(data);
}

import { createHash } from "node:crypto";
import type { Profile } from "./contracts.js";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Stable rule identity for profile discovery, independent of model storage. */
export function profileDigest(profile: Profile): string {
  return createHash("sha256").update(canonical(profile)).digest("hex");
}

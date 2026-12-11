import { createHash } from "node:crypto";
import { Schema } from "effect";
import type { ReadObject } from "../../lib/types.ts";
import {
  fsWorkItemDependency,
  type WorkItem,
  WorkItemIDSchema,
  WorkItemSchema,
} from "./schemas.ts";

export const sha256Hex = (value: string): string =>
  createHash("sha256").update(value, "utf8").digest("hex");
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Native stored-record conversion: legacy `relations.dependsOn: string[]`
 * becomes typed FS dependencies. Diagram-artifact conversion is a later
 * phase; candidates carry a `kind` so that phase can extend this same
 * preview/apply skeleton without changing the selection protocol.
 */
export interface ProgressDependencyConversionCandidate {
  readonly id: string;
  readonly kind: "native-work-item-dependencies";
  readonly type: "work_item";
  readonly recordId: string;
  readonly path: string;
  readonly checksum: string;
  readonly dependencyCount: number;
  readonly targetIds: readonly string[];
}
export interface ProgressDependencyConversionInvalid {
  readonly recordId: string;
  readonly path: string;
  readonly reason: string;
}
export interface ProgressDependencyConversionPlan {
  readonly schema: "progress-dependency-conversion-plan/v1";
  readonly candidates: readonly ProgressDependencyConversionCandidate[];
  readonly invalid: readonly ProgressDependencyConversionInvalid[];
  readonly preimage: string;
}
export interface ProgressDependencyConversionResult {
  readonly schema: "progress-dependency-conversion-result/v1";
  readonly results: readonly {
    readonly id: string;
    readonly recordId: string;
    readonly path: string;
    readonly state: "applied" | "already-applied" | "failed";
    readonly reason?: string;
    readonly guidance?: string;
  }[];
  readonly remaining: readonly ProgressDependencyConversionCandidate[];
  readonly rePreviewRequired?: boolean;
}

export type LegacyWorkItemConversion =
  | { readonly kind: "candidate"; readonly object: WorkItem }
  | { readonly kind: "already-typed" }
  | { readonly kind: "invalid"; readonly reason: string };

/**
 * Pure raw-record conversion. Reads the stored JSON shape directly, so a
 * pre-flip record that no longer decodes under the new schema is still
 * convertible. The converted record must decode under WorkItemSchema
 * (via its JSON codec, matching how stored files are read) before it can
 * be written; anything else is reported invalid, never half-written.
 */
export function convertLegacyWorkItemRaw(raw: unknown): LegacyWorkItemConversion {
  if (!isRecord(raw)) return { kind: "invalid", reason: "RECORD_NOT_OBJECT" };
  const relations = raw.relations;
  if (!isRecord(relations)) return { kind: "invalid", reason: "MISSING_RELATIONS" };
  const legacy = relations.dependsOn;
  if (legacy === undefined) {
    return Array.isArray(relations.dependencies)
      ? { kind: "already-typed" }
      : { kind: "invalid", reason: "MISSING_DEPENDENCIES_AND_DEPENDS_ON" };
  }
  if (relations.dependencies !== undefined)
    return { kind: "invalid", reason: "AMBIGUOUS_RELATIONS: both dependsOn and dependencies" };
  if (!Array.isArray(legacy) || legacy.some((entry) => typeof entry !== "string"))
    return { kind: "invalid", reason: "DEPENDS_ON_NOT_STRING_ARRAY" };
  const recordId = typeof raw.id === "string" ? raw.id.toLowerCase() : "";
  const targetIds: string[] = [];
  for (const entry of legacy as string[]) {
    const targetId = entry.toLowerCase();
    if (!Schema.is(WorkItemIDSchema)(targetId))
      return { kind: "invalid", reason: `INVALID_TARGET_ID: ${entry}` };
    if (targetId === recordId) return { kind: "invalid", reason: "SELF_DEPENDENCY" };
    if (!targetIds.includes(targetId)) targetIds.push(targetId);
  }
  const { dependsOn: _legacy, ...withoutLegacy } = relations;
  const convertedRaw = {
    ...raw,
    relations: { ...withoutLegacy, dependencies: targetIds.map(fsWorkItemDependency) },
  };
  try {
    // Mirror ObjectRegistry.decode: decoded (Date) form first, then the JSON codec.
    let object: WorkItem;
    try {
      object = Schema.decodeUnknownSync(WorkItemSchema)(convertedRaw);
    } catch {
      object = Schema.decodeUnknownSync(Schema.toCodecJson(WorkItemSchema))(convertedRaw);
    }
    return { kind: "candidate", object };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: "invalid", reason: `DECODE_FAILED: ${message.split("\n")[0]?.slice(0, 300)}` };
  }
}

export function rawStoredRecord(source: ReadObject): unknown {
  // Partial sources failed strict decode (the pre-flip shape); their parsed
  // frontmatter JSON is the raw stored record. Public facades may strip the
  // internal `json` field, leaving the recovered record in `object`.
  // Complete sources are already decoded and classify as already-typed.
  if (!source.partial) return source.object;
  return (source as { readonly json?: unknown }).json ?? source.object;
}

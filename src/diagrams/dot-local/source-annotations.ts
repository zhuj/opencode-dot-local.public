import { z } from "zod";
import {
  isLegacyRelationAnnotationSourcePath,
  isRelationAnnotationSourcePath,
} from "../../subsystems/domain-objects/storage.ts";
import type { AssertionAnnotation } from "../../subsystems/semantics/contracts.ts";
import { assertionAnnotationSchema } from "../../subsystems/semantics/schemas.ts";
import type {
  Diagnostic,
  FlexCard,
  ModelDocument,
  ObjectAttributes,
  ObjectMetadata,
  ObjectTags,
} from "../contracts.js";
import { DomainError } from "../contracts.js";
import { flexCardsSchema } from "../flex-cards.js";
import { objectMetadataSchema, objectTagsSchema } from "../object-attributes.js";
import { identifierSchema } from "../profiles.js";

/** Shared attributes never replace authoritative native fields or relation endpoints. */
export type SourceAnnotation = {
  id: string;
  kind: "edge";
  metadata?: ObjectMetadata;
  tags?: ObjectTags;
  flex?: FlexCard[];
  assertion?: AssertionAnnotation;
};
export const sourceAnnotationSchema = z
  .object({
    id: identifierSchema,
    kind: z.literal("edge"),
    metadata: objectMetadataSchema.optional(),
    tags: objectTagsSchema.optional(),
    flex: flexCardsSchema.optional(),
    assertion: assertionAnnotationSchema.optional(),
  })
  .strict();

export interface SourceAnnotationFile {
  readonly path: string;
  readonly data: unknown;
}
export interface ResolvedSourceAnnotation<File extends SourceAnnotationFile> {
  readonly annotation: SourceAnnotation;
  readonly primary: File;
  /** Equivalent historical copies can be removed only with their observed checksums. */
  readonly legacy: readonly File[];
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(Reflect.get(value, key))}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** Read compatibility never selects a winning version or merges stale declarations into canonical attributes. */
export function reconcileSourceAnnotations<File extends SourceAnnotationFile>(
  files: readonly File[],
): ResolvedSourceAnnotation<File>[] {
  const groups = new Map<
    string,
    { canonical?: File; legacy?: File; annotation: SourceAnnotation }
  >();
  for (const file of files) {
    const canonical = isRelationAnnotationSourcePath(file.path);
    if (!canonical && !isLegacyRelationAnnotationSourcePath(file.path))
      throw new DomainError(
        "INVALID_SOURCE_ANNOTATION",
        "Relationship attributes must have a canonical or supported legacy source path.",
        [],
        422,
      );
    const annotation = sourceAnnotationSchema.parse(file.data) as SourceAnnotation;
    const previous = groups.get(annotation.id);
    const role = canonical ? "canonical" : "legacy";
    if (previous?.[role])
      throw new DomainError(
        "DUPLICATE_SOURCE_ID",
        `Multiple relationship attribute files claim the same identity: ${annotation.id}`,
        [],
        409,
      );
    if (previous && canonicalJson(previous.annotation) !== canonicalJson(annotation))
      throw new DomainError(
        "SOURCE_ANNOTATION_CONFLICT",
        "Canonical and legacy relationship attributes differ for " +
          annotation.id +
          ". Resolve the retained source files explicitly before editing.",
        [],
        409,
      );
    groups.set(annotation.id, { ...previous, [role]: file, annotation });
  }
  return [...groups.values()].map((group) => ({
    annotation: structuredClone(group.annotation),
    primary: (group.canonical ?? group.legacy)!,
    legacy: group.canonical && group.legacy ? [group.legacy] : [],
  }));
}

export function sourceAnnotationFor(
  kind: "node" | "edge",
  object: ObjectAttributes & { id: string; assertion?: AssertionAnnotation },
): SourceAnnotation | undefined {
  if (kind === "node") return undefined;
  const fields = ["metadata", "tags", "flex", "assertion"] as const;
  const attributes = Object.fromEntries(
    fields
      .filter((field) => object[field] !== undefined)
      .map((field) => [field, structuredClone(object[field])]),
  );
  return Object.keys(attributes).length
    ? ({ id: object.id, kind, ...attributes } as SourceAnnotation)
    : undefined;
}

export function withoutSourceAnnotations(
  kind: "node" | "edge",
  object: (ObjectAttributes & { id: string; assertion?: AssertionAnnotation }) | undefined,
): unknown {
  if (!object || kind === "node") return object;
  const result = { ...object };
  delete result.flex;
  delete result.metadata;
  delete result.tags;
  delete result.assertion;
  return result;
}

/** An unavailable native relation keeps its sidecar; registry edits cannot validate its type binding. */
export function orphanAnnotationFlexDiagnostics(
  before: ModelDocument,
  after: ModelDocument,
  annotations: readonly SourceAnnotation[],
): Diagnostic[] {
  const previous = before.flexCardTypes ?? {};
  const next = after.flexCardTypes ?? {};
  const changed = new Set(
    [...new Set([...Object.keys(previous), ...Object.keys(next)])].filter(
      (name) => JSON.stringify(previous[name]) !== JSON.stringify(next[name]),
    ),
  );
  return annotations
    .filter(
      (annotation) =>
        !Object.hasOwn(after.relationships, annotation.id) &&
        annotation.flex?.some((card) => changed.has(card.type)),
    )
    .slice(0, 100)
    .map((annotation) => ({
      code: "orphan_flex_card_type",
      severity: "error",
      elementIds: [annotation.id],
      message: `Restore native relationship "${annotation.id}" before changing a card definition used by its retained annotation.`,
    }));
}

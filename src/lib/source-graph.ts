import { isValidId } from "./base-schema.ts";
import { objectKey, type ScanResult } from "./filesystem.ts";
import type { ObjectRef, SemanticReference } from "./model/index.ts";
import { projectObjectVisibility } from "./object-visibility.ts";
import type { ObjectDefinition, ReadDocument, RelationDescriptor } from "./types.ts";

/** A source observation, not a unique identity: conflicting files remain separate nodes. */
export interface SourceGraphNode extends ObjectRef {
  /** Decoded schema data, or recovered header data when partial; the Markdown body is excluded. */
  readonly header: Readonly<Record<string, unknown>>;
  readonly source: { readonly path: string; readonly checksum: string };
  readonly partial: boolean;
  /** Fields are relative to `relations`; target types come exclusively from the registry. */
  readonly references: readonly SemanticReference[];
}

export interface SourceGraphIssue {
  readonly code: string;
  readonly message: string;
  readonly path?: string;
}

/** One bounded source scan. Completeness never implies an atomic or cached view of the vault. */
export interface SourceGraphSnapshot {
  readonly nodes: readonly SourceGraphNode[];
  /** False when discovery, identities, or safely projected relation data are incomplete. */
  readonly complete: boolean;
  readonly issues: readonly SourceGraphIssue[];
  readonly observedAt: string;
  readonly consistency: "non-transactional";
}

/** Do not traverse prototypes, accessors, or arrays when interpreting a declared object path. */
const INVALID_PATH_VALUE = Symbol("invalid source relation path");

function ownPath(value: unknown, path: string): unknown {
  let current = value;
  for (const segment of path.split(".")) {
    if (current === undefined) return undefined;
    if (current === null || typeof current !== "object" || Array.isArray(current))
      return INVALID_PATH_VALUE;
    const property = Object.getOwnPropertyDescriptor(current, segment);
    if (!property) return undefined;
    if (!("value" in property)) return INVALID_PATH_VALUE;
    current = property.value;
  }
  return current;
}

interface RelationTargetRef {
  readonly id: string;
  readonly type?: string;
}

/**
 * A many/one reference field holds plain ids or typed reference envelopes
 * ({targetType, targetId, ...}); envelopes name their actual target type,
 * plain ids use the descriptor's declared type.
 */
function targetRefOf(value: unknown): RelationTargetRef | undefined {
  if (typeof value === "string") return isValidId(value) ? { id: value } : undefined;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return undefined;
  const envelope = value as Record<string, unknown>;
  if (typeof envelope.targetId !== "string" || !isValidId(envelope.targetId)) return undefined;
  if (envelope.targetType === undefined) return { id: envelope.targetId };
  return typeof envelope.targetType === "string" && envelope.targetType.length > 0
    ? { id: envelope.targetId, type: envelope.targetType }
    : undefined;
}

function relationTargets(
  value: unknown,
  cardinality: RelationDescriptor["cardinality"],
): readonly RelationTargetRef[] | undefined {
  if (value === undefined) return [];
  if (cardinality === "one") {
    if (value === null) return [];
    const ref = targetRefOf(value);
    return ref ? [ref] : undefined;
  }
  if (!Array.isArray(value)) return undefined;
  const refs = value.map(targetRefOf);
  return refs.every((ref) => ref !== undefined) ? refs : undefined;
}

/**
 * Project a scan once without resolving targets, selecting duplicate owners, or inferring
 * application semantics. Unlike the diagnostic relation graph, this projection never
 * substitutes another type merely because it contains the same target id.
 */
export function projectSourceGraph(
  sourceScan: ScanResult,
  definitions: readonly ObjectDefinition[],
  signal?: AbortSignal,
): SourceGraphSnapshot {
  signal?.throwIfAborted();
  const { scan, excludedKeys } = projectObjectVisibility(sourceScan);
  const descriptors = new Map(
    definitions.map((definition) => [definition.name, definition.relations ?? []]),
  );
  const issues: SourceGraphIssue[] = scan.issues.map((issue) => ({ ...issue }));
  const issueKeys = new Set(
    issues.map((issue) => JSON.stringify([issue.path, issue.code, issue.message])),
  );
  const reportedCodes = new Set(issues.map((issue) => JSON.stringify([issue.path, issue.code])));
  const addIssue = (issue: SourceGraphIssue) => {
    const key = JSON.stringify([issue.path, issue.code, issue.message]);
    if (issueKeys.has(key)) return;
    issueKeys.add(key);
    reportedCodes.add(JSON.stringify([issue.path, issue.code]));
    issues.push(issue);
  };
  const nodes: SourceGraphNode[] = [];
  const project = (document: ReadDocument) => {
    signal?.throwIfAborted();
    const references: SemanticReference[] = [];
    // Descriptors address decoded fields. A codec may use different names on disk.
    const relations = ownPath(document.object, "relations");
    for (const descriptor of descriptors.get(document.type) ?? []) {
      const targets = relationTargets(ownPath(relations, descriptor.path), descriptor.cardinality);
      if (targets === undefined) {
        addIssue({
          code: "RELATION_VALUE",
          message: `The declared relation field relations.${descriptor.path} is not a valid ${descriptor.cardinality} reference field.`,
          path: document.path,
        });
        continue;
      }
      for (const ref of targets) {
        const targetType = ref.type ?? descriptor.targetType;
        if (excludedKeys.has(objectKey(targetType, ref.id))) continue;
        references.push({
          field: descriptor.path,
          kind: descriptor.kind,
          target: { type: targetType, id: ref.id },
        });
      }
    }
    if (document.partial) {
      for (const issue of document.issues)
        if (!reportedCodes.has(JSON.stringify([document.path, issue.code])))
          addIssue({ ...issue, path: document.path });
      if (!document.issues.length)
        addIssue({
          code: "PARTIAL",
          message: "Only a partial source header was recovered.",
          path: document.path,
        });
    }
    nodes.push({
      type: document.type,
      id: document.object.id,
      header: { ...document.object },
      source: { path: document.path, checksum: document.checksum },
      partial: document.partial === true,
      references,
    });
  };
  for (const document of scan.documents) project(document);
  for (const document of scan.conflictedDocuments ?? []) project(document);
  signal?.throwIfAborted();
  return {
    nodes,
    complete: scan.complete && scan.conflictedKeys.length === 0 && issues.length === 0,
    issues,
    observedAt: new Date().toISOString(),
    consistency: "non-transactional",
  };
}

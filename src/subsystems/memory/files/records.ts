import { createHash } from "node:crypto";
import { parse as parseYaml } from "yaml";
import { FrameworkError } from "../../../lib/errors.ts";
import { authorizeStorageRoot, scanStorageDocuments } from "../../file-storage.ts";
import {
  type ObjectReferenceProjection,
  projectObjectReferences,
} from "../../object-references.ts";
import {
  MEMORY_FILE_CATEGORIES,
  MEMORY_FILE_STATUSES,
  type MemoryFileCategory,
  type MemoryFileStatus,
  type MemoryFilesConfig,
} from "./config.ts";

export const MEMORY_ROOT_RELATIVE = ".local/.memory";

export function documentKeyFor(relativePath: string): string {
  return `mf:${Buffer.from(relativePath, "utf8").toString("base64url")}`;
}

export function decodeDocumentKey(key: string): string | undefined {
  if (!key.startsWith("mf:")) return undefined;
  const decoded = Buffer.from(key.slice(3), "base64url").toString("utf8");
  return decoded.length === 0 || decoded.includes("\0") ? undefined : decoded;
}

export const sha256Hex = (content: string | Buffer): string =>
  createHash("sha256").update(content).digest("hex");

export type MemoryFileClass = "entry" | "index" | "note";

export interface ParseIssue {
  readonly code: string;
  readonly message: string;
}

export interface ParsedDocument extends ObjectReferenceProjection {
  readonly raw: string;
  readonly body: string;
  readonly checksum: string;
  readonly id: string | null;
  /** PM-* IDs are preserved verbatim on writes and never regenerated. */
  readonly title: string | null;
  readonly category: string | null;
  readonly status: MemoryFileStatus | null;
  readonly summary: string | null;
  readonly scope: readonly string[];
  readonly tags: readonly string[];
  readonly confidence: string | null;
  readonly reviewAfter: string | null;
  readonly created: string | null;
  readonly updated: string | null;
  readonly relations: Readonly<Record<string, readonly string[]>>;
  readonly valid: boolean;
  readonly issues: readonly ParseIssue[];
  readonly note: boolean;
}

const publicIssueMessages: Readonly<Record<string, string>> = {
  UNVALIDATED_NOTE: "This document has no record frontmatter and is an untriaged note.",
  INVALID_METADATA: "The record frontmatter is not a valid YAML mapping.",
  MISSING_ID: "The record has no nonblank identifier.",
  MISSING_CATEGORY: "The record has no category.",
  INVALID_CATEGORY: "The record category is not recognized.",
};

/** The records-only view does not infer lifecycle or trust from structural validity. */
export function isMemoryRecord(
  document: Pick<ParsedDocument, "valid" | "note">,
  ambiguous = false,
): boolean {
  return document.valid && !document.note && !ambiguous;
}

/** Safe, bounded explanations: parser messages can quote arbitrary authored source text. */
export function memoryRecordPresentation(
  document: Pick<ParsedDocument, "valid" | "note" | "issues">,
  ambiguous = false,
) {
  const issues = new Map<string, ParseIssue>();
  for (const issue of document.issues) {
    const message = Object.hasOwn(publicIssueMessages, issue.code)
      ? publicIssueMessages[issue.code]
      : undefined;
    if (message !== undefined) issues.set(issue.code, { code: issue.code, message });
    else
      issues.set("RECORD_DIAGNOSTIC", {
        code: "RECORD_DIAGNOSTIC",
        message: "The record parser reported an additional issue. Inspect its source.",
      });
  }
  if (document.note && !issues.has("UNVALIDATED_NOTE"))
    issues.set("NOTE_DOCUMENT", {
      code: "NOTE_DOCUMENT",
      message: "This document is classified as a note; active status does not change its kind.",
    });
  if (ambiguous)
    issues.set("AMBIGUOUS_ID", {
      code: "AMBIGUOUS_ID",
      message: "Multiple observed documents declare this identifier.",
    });
  return {
    documentKind: document.note ? ("note" as const) : ("record" as const),
    valid: document.valid,
    ambiguous,
    issues: [...issues.values()].slice(0, 8),
    issuesOmitted: Math.max(0, issues.size - 8),
  };
}

const frontmatterBoundary = /^(?:\uFEFF)?---(?:\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/;

const RELATION_KEYS = [
  "buildsOn",
  "supersedes",
  "contradicts",
  "relatedTo",
  "implements",
  "constrains",
  "motivatedBy",
  "validatedBy",
  "builds_on",
  "supersedes",
  "contradicts",
  "related_to",
  "implements",
  "constrains",
  "motivated_by",
  "validated_by",
] as const;

const asTrimmedString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

const asStringArray = (value: unknown): readonly string[] => {
  if (!Array.isArray(value)) return [];
  const strings = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  return [...new Set(strings)];
};

const REGISTRY = new Set<string>(MEMORY_FILE_CATEGORIES);

const normalizeRelations = (
  source: Record<string, unknown>,
): Readonly<Record<string, readonly string[]>> => {
  const out: Record<string, string[]> = {};
  const aliases: Record<string, string> = {
    buildsOn: "buildsOn",
    builds_on: "buildsOn",
    supersedes: "supersedes",
    contradicts: "contradicts",
    relatedTo: "relatedTo",
    related_to: "relatedTo",
    implements: "implements",
    constrains: "constrains",
    motivatedBy: "motivatedBy",
    motivated_by: "motivatedBy",
    validatedBy: "validatedBy",
    validated_by: "validatedBy",
  };
  for (const [key, value] of Object.entries(source)) {
    const canonical = aliases[key];
    if (canonical !== undefined) out[canonical] = [...new Set(asStringArray(value))];
  }
  return out;
};

/** Parses one document without normalizing content. Failures degrade to diagnostics, never throw. */
export function parseMemoryDocument(bytes: Buffer): ParsedDocument {
  const issues: ParseIssue[] = [];
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const checksum = sha256Hex(bytes);
  let body = decoded;
  let parsed: Record<string, unknown> | undefined;
  let note = false;
  const match = frontmatterBoundary.exec(decoded);
  if (match === null) {
    note = true;
    issues.push({
      code: "UNVALIDATED_NOTE",
      message: "No frontmatter; treating as an untriaged note.",
    });
  } else {
    body = decoded.slice(match[0].length);
    try {
      const value = parseYaml(match[1] ?? "", {
        maxAliasCount: 0,
        strict: true,
        uniqueKeys: true,
      }) as unknown;
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        note = true;
        issues.push({ code: "INVALID_METADATA", message: "Frontmatter must be a mapping." });
      } else parsed = value as Record<string, unknown>;
    } catch (error) {
      issues.push({
        code: "INVALID_METADATA",
        message: `Frontmatter could not be parsed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  const rawCategory = parsed ? asTrimmedString(parsed.category)?.toLowerCase() : undefined;
  const statusValue = parsed ? asTrimmedString(parsed.status)?.toLowerCase() : undefined;
  const id = parsed ? asTrimmedString(parsed.id) : undefined;
  if (parsed !== undefined) {
    if (id === undefined)
      issues.push({ code: "MISSING_ID", message: "The record has no nonblank identifier." });
    if (rawCategory === undefined)
      issues.push({ code: "MISSING_CATEGORY", message: "The record has no category." });
    else if (!REGISTRY.has(rawCategory))
      issues.push({ code: "INVALID_CATEGORY", message: "The record category is not recognized." });
  }
  const valid =
    issues.every((issue) => issue.code === "UNVALIDATED_NOTE") &&
    id !== undefined &&
    rawCategory !== undefined &&
    REGISTRY.has(rawCategory);
  const status = ([...MEMORY_FILE_STATUSES] as readonly string[]).includes(statusValue ?? "")
    ? (statusValue as MemoryFileStatus)
    : null;
  const relations = parsed ? normalizeRelations(parsed) : {};
  return {
    raw: decoded,
    body,
    checksum,
    id: id ?? null,
    title: parsed ? (asTrimmedString(parsed.title) ?? null) : null,
    category: rawCategory !== undefined && REGISTRY.has(rawCategory) ? rawCategory : null,
    status,
    summary: parsed ? (asTrimmedString(parsed.summary) ?? null) : null,
    scope: parsed ? asStringArray(parsed.scope) : [],
    tags: parsed ? asStringArray(parsed.tags) : [],
    confidence: parsed ? (asTrimmedString(parsed.confidence) ?? null) : null,
    reviewAfter: parsed
      ? (asTrimmedString(parsed.review_after ?? parsed.reviewAfter) ?? null)
      : null,
    created: parsed ? (asTrimmedString(parsed.created) ?? null) : null,
    updated: parsed ? (asTrimmedString(parsed.updated) ?? null) : null,
    relations,
    ...projectObjectReferences(relations),
    valid,
    issues,
    note,
  };
}

export type MemoryRootState =
  | { readonly present: true; readonly absolute: string }
  | { readonly present: false };

export async function authorizeMemoryRoot(
  root: string,
  confineWithin = root,
): Promise<MemoryRootState> {
  return authorizeStorageRoot(root, confineWithin);
}

export interface DiscoveredDocument extends ParsedDocument {
  readonly relativePath: string;
  readonly category: string | null;
}

export interface ScanIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface ScanResult {
  readonly present: boolean;
  readonly documents: readonly DiscoveredDocument[];
  readonly directories: readonly string[];
  readonly indexFiles: number;
  readonly indexPaths: readonly string[];
  readonly issues: readonly ScanIssue[];
  readonly complete: boolean;
  readonly truncated: boolean;
}

const CATEGORY_SEGMENT = new Set<string>(MEMORY_FILE_CATEGORIES);

/** Exactly one known-category segment per path; the filename may carry any kebab-ish stub. */
export function classificationFor(relativePath: string): {
  category: MemoryFileCategory | "queue" | null;
  note: boolean;
} {
  const parts = relativePath.split("/");
  const categories = parts.filter((part) => CATEGORY_SEGMENT.has(part));
  if (categories.length !== 1) return { category: null, note: true };
  const category = categories[0];
  // Notes: everything under queue/ is an untriaged note; elsewhere must be a known category.
  if (category === "queue") return { category: "queue", note: true };
  return { category: category as MemoryFileCategory, note: false };
}

export async function scanMemorySource(config: MemoryFilesConfig): Promise<ScanResult> {
  const { files, ...scan } = await scanStorageDocuments(config);
  const documents = files.map(({ relativePath, bytes }) => {
    const parsed = parseMemoryDocument(bytes);
    const cls = classificationFor(relativePath);
    const category = parsed.category ?? cls.category;
    return {
      ...parsed,
      relativePath,
      category,
      note: cls.note || category === "queue" || !parsed.valid,
    };
  });
  return { ...scan, documents };
}

export const safeRelativePath = (candidate: string): string => {
  const normalized = candidate.replace(/\\/g, "/");
  if (
    normalized.length === 0 ||
    normalized.startsWith("/") ||
    normalized.includes("\0") ||
    normalized.split("/").some((segment) => segment === ".." || segment === "." || segment === "")
  )
    throw new FrameworkError("UNSAFE_PATH", `Unsafe memory path: ${JSON.stringify(candidate)}`);
  return normalized
    .split("/")
    .filter((segment) => segment.length > 0)
    .join("/");
};

export function markDuplicates(documents: readonly DiscoveredDocument[]): {
  readonly ids: ReadonlyMap<string, number>;
  readonly ambiguous: ReadonlySet<string>;
} {
  const ids = new Map<string, number>();
  const ambiguous = new Set<string>();
  for (const document of documents) {
    if (document.id === null) continue;
    ids.set(document.id, (ids.get(document.id) ?? 0) + 1);
  }
  for (const [id, count] of ids) if (count > 1) ambiguous.add(id);
  return { ids, ambiguous };
}

export { RELATION_KEYS };

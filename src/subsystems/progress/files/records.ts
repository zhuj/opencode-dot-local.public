import { createHash } from "node:crypto";
import { basename } from "node:path";
import { parse as parseYaml } from "yaml";
import { FrameworkError } from "../../../lib/errors.ts";
import { authorizeStorageRoot, scanStorageDocuments } from "../../file-storage.ts";
import {
  type ObjectReferenceProjection,
  projectObjectReferences,
} from "../../object-references.ts";
import type { ProgressFilesConfig } from "./config.ts";

export const PROGRESS_ROOT_DIRECTORY = ".local/.progress";

/** Encodes a source-relative POSIX path as a dense, injective document key. */
export function documentKeyFor(relativePath: string): string {
  return `pf:${Buffer.from(relativePath, "utf8").toString("base64url")}`;
}

export function decodeDocumentKey(key: string): string | undefined {
  if (!key.startsWith("pf:")) return undefined;
  const decoded = Buffer.from(key.slice(3), "base64url").toString("utf8");
  return decoded.length === 0 || decoded.includes("\0") ? undefined : decoded;
}

export function checksumOf(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function sha256Hex(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

export interface ParseIssue {
  readonly code: string;
  readonly message: string;
}

export interface ParsedDocument extends ObjectReferenceProjection {
  readonly raw: string;
  readonly body: string;
  readonly checksum: string;
  readonly id: string | null;
  readonly title: string | null;
  readonly created: string | null;
  readonly updated: string | null;
  readonly status: string | null;
  readonly priority: string | null;
  readonly tags: readonly string[];
  readonly related: readonly string[];
  readonly valid: boolean;
  readonly issues: readonly ParseIssue[];
}

const frontmatterBoundary = /^(?:\uFEFF)?---(?:\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/;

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

/** Parses one record without normalizing content. Failures degrade to diagnostics, never an exception. */
export function parseProgressDocument(bytes: Buffer): ParsedDocument {
  const issues: ParseIssue[] = [];
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const checksum = checksumOf(bytes);
  let body = decoded;
  let parsed: Record<string, unknown> | undefined;
  const match = frontmatterBoundary.exec(decoded);
  if (match === null) {
    issues.push({ code: "INVALID_METADATA", message: "Missing or malformed frontmatter." });
  } else {
    body = decoded.slice(match[0].length);
    const boundary = match[0];
    void boundary;
    try {
      const value = parseYaml(match[1] ?? "", {
        maxAliasCount: 0,
        strict: true,
        uniqueKeys: true,
      }) as unknown;
      if (typeof value !== "object" || value === null || Array.isArray(value))
        issues.push({ code: "INVALID_METADATA", message: "Frontmatter must be a mapping." });
      else parsed = value as Record<string, unknown>;
    } catch (error) {
      issues.push({
        code: "INVALID_METADATA",
        message: `Frontmatter could not be parsed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  const id = parsed ? asTrimmedString(parsed.id) : undefined;
  if (parsed && id === undefined)
    issues.push({ code: "INVALID_METADATA", message: "Frontmatter is missing an id." });
  const title = parsed ? asTrimmedString(parsed.title) : undefined;
  const statusValue = parsed ? asTrimmedString(parsed.status) : undefined;
  const valid = issues.length === 0 && id !== undefined;
  const related = parsed ? asStringArray(parsed.related) : [];
  return {
    raw: decoded,
    body,
    checksum,
    id: id ?? null,
    title: title ?? null,
    created: parsed ? (asTrimmedString(parsed.created) ?? null) : null,
    updated: parsed ? (asTrimmedString(parsed.updated) ?? null) : null,
    status: statusValue === undefined ? null : statusValue.toLowerCase(),
    priority: parsed ? (asTrimmedString(parsed.priority)?.toLowerCase() ?? null) : null,
    tags: parsed ? asStringArray(parsed.tags) : [],
    related,
    ...projectObjectReferences({ related }),
    valid,
    issues,
  };
}

export type ProgressRootState =
  | { readonly present: true; readonly absolute: string }
  | { readonly present: false };

/** Authorizes the logical source root and permitted project/home symlink targets without creating storage. */
export async function authorizeProgressRoot(
  root: string,
  confineWithin = root,
): Promise<ProgressRootState> {
  return authorizeStorageRoot(root, confineWithin);
}

export interface DiscoveredDocument extends ParsedDocument {
  readonly relativePath: string;
}

export interface ScanIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export interface ScanResult {
  readonly present: boolean;
  /** Records discovered. Empty when the tree is absent. */
  readonly documents: readonly DiscoveredDocument[];
  /** Directories (POSIX paths relative to the root), used by doctor/repair diagnostics. */
  readonly directories: readonly string[];
  /** Non-record markdown files observed but not indexed (e.g. index.md) — count only. */
  readonly indexFiles: number;
  readonly issues: readonly ScanIssue[];
  /** True only when discovery is known-complete and every read succeeded. */
  readonly complete: boolean;
  /** True when a configured bound truncated the scan; nothing may be deleted. */
  readonly truncated: boolean;
}

export async function scanProgressSource(config: ProgressFilesConfig): Promise<ScanResult> {
  const { files, ...scan } = await scanStorageDocuments(config);
  const documents = files.map(({ relativePath, bytes }) => {
    return { ...parseProgressDocument(bytes), relativePath };
  });
  return { ...scan, documents };
}

/** Duplicate detection is a property of a complete view of the source, not of one file. */
export function markDuplicates(documents: DiscoveredDocument[]): {
  ids: Map<string, number>;
  ambiguous: Set<string>;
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

export function safeRelativePath(candidate: string): string {
  const normalized = candidate.replace(/\\/g, "/");
  if (
    normalized.length === 0 ||
    normalized.startsWith("/") ||
    normalized.includes("\0") ||
    normalized.split("/").some((segment) => segment === ".." || segment === "." || segment === "")
  )
    throw new FrameworkError("UNSAFE_PATH", `Unsafe progress path: ${JSON.stringify(candidate)}`);
  const value = normalized
    .split("/")
    .filter((segment) => segment.length > 0)
    .join("/");
  if (value.length === 0) throw new FrameworkError("UNSAFE_PATH", "Unsafe progress path.");
  return value;
}

export function baseName(pathLike: string): string {
  return basename(pathLike);
}

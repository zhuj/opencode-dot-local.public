import { type ObjectReferenceProjection } from "../../object-references.ts";
import { type MemoryFileCategory, type MemoryFileStatus, type MemoryFilesConfig } from "./config.ts";
export declare const MEMORY_ROOT_RELATIVE = ".local/.memory";
export declare function documentKeyFor(relativePath: string): string;
export declare function decodeDocumentKey(key: string): string | undefined;
export declare const sha256Hex: (content: string | Buffer) => string;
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
/** The records-only view does not infer lifecycle or trust from structural validity. */
export declare function isMemoryRecord(document: Pick<ParsedDocument, "valid" | "note">, ambiguous?: boolean): boolean;
/** Safe, bounded explanations: parser messages can quote arbitrary authored source text. */
export declare function memoryRecordPresentation(document: Pick<ParsedDocument, "valid" | "note" | "issues">, ambiguous?: boolean): {
    documentKind: "note" | "record";
    valid: boolean;
    ambiguous: boolean;
    issues: ParseIssue[];
    issuesOmitted: number;
};
declare const RELATION_KEYS: readonly ["buildsOn", "supersedes", "contradicts", "relatedTo", "implements", "constrains", "motivatedBy", "validatedBy", "builds_on", "supersedes", "contradicts", "related_to", "implements", "constrains", "motivated_by", "validated_by"];
/** Parses one document without normalizing content. Failures degrade to diagnostics, never throw. */
export declare function parseMemoryDocument(bytes: Buffer): ParsedDocument;
export type MemoryRootState = {
    readonly present: true;
    readonly absolute: string;
} | {
    readonly present: false;
};
export declare function authorizeMemoryRoot(root: string, confineWithin?: string): Promise<MemoryRootState>;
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
/** Exactly one known-category segment per path; the filename may carry any kebab-ish stub. */
export declare function classificationFor(relativePath: string): {
    category: MemoryFileCategory | "queue" | null;
    note: boolean;
};
export declare function scanMemorySource(config: MemoryFilesConfig): Promise<ScanResult>;
export declare const safeRelativePath: (candidate: string) => string;
export declare function markDuplicates(documents: readonly DiscoveredDocument[]): {
    readonly ids: ReadonlyMap<string, number>;
    readonly ambiguous: ReadonlySet<string>;
};
export { RELATION_KEYS };

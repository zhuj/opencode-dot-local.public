import { type ObjectReferenceProjection } from "../../object-references.ts";
import type { ProgressFilesConfig } from "./config.ts";
export declare const PROGRESS_ROOT_DIRECTORY = ".local/.progress";
/** Encodes a source-relative POSIX path as a dense, injective document key. */
export declare function documentKeyFor(relativePath: string): string;
export declare function decodeDocumentKey(key: string): string | undefined;
export declare function checksumOf(bytes: Buffer): string;
export declare function sha256Hex(content: string | Buffer): string;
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
/** Parses one record without normalizing content. Failures degrade to diagnostics, never an exception. */
export declare function parseProgressDocument(bytes: Buffer): ParsedDocument;
export type ProgressRootState = {
    readonly present: true;
    readonly absolute: string;
} | {
    readonly present: false;
};
/** Authorizes the logical source root and permitted project/home symlink targets without creating storage. */
export declare function authorizeProgressRoot(root: string, confineWithin?: string): Promise<ProgressRootState>;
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
export declare function scanProgressSource(config: ProgressFilesConfig): Promise<ScanResult>;
/** Duplicate detection is a property of a complete view of the source, not of one file. */
export declare function markDuplicates(documents: DiscoveredDocument[]): {
    ids: Map<string, number>;
    ambiguous: Set<string>;
};
export declare function safeRelativePath(candidate: string): string;
export declare function baseName(pathLike: string): string;

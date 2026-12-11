import { type ScanResult } from "./filesystem.ts";
import type { ObjectRef, SemanticReference } from "./model/index.ts";
import type { ObjectDefinition } from "./types.ts";
/** A source observation, not a unique identity: conflicting files remain separate nodes. */
export interface SourceGraphNode extends ObjectRef {
    /** Decoded schema data, or recovered header data when partial; the Markdown body is excluded. */
    readonly header: Readonly<Record<string, unknown>>;
    readonly source: {
        readonly path: string;
        readonly checksum: string;
    };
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
/**
 * Project a scan once without resolving targets, selecting duplicate owners, or inferring
 * application semantics. Unlike the diagnostic relation graph, this projection never
 * substitutes another type merely because it contains the same target id.
 */
export declare function projectSourceGraph(sourceScan: ScanResult, definitions: readonly ObjectDefinition[], signal?: AbortSignal): SourceGraphSnapshot;

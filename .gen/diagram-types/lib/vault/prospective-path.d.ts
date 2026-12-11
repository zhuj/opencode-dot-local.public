/**
 * Metadata-only alias inspection for preflight checks. Unlike operational path
 * resolution, this follows a dangling directory link to its prospective target
 * without creating it. Never use this helper to authorize a source read/write.
 */
export declare function resolveProspectiveAllowedPath(filename: string, allowedRoots: readonly string[]): Promise<string>;
/** Synchronous metadata-only counterpart for synchronous SQLite constructors. */
export declare function resolveProspectiveAllowedPathSync(filename: string, allowedRoots: readonly string[]): string;

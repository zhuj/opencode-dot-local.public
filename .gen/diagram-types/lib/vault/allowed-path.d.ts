export interface AllowedPathOptions {
    /** Resolve an absent tail without creating it. Dangling links are never creation targets. */
    readonly allowMissing?: boolean;
}
/** Canonical authorization roots shared by the descriptor-backed filesystem. */
export declare class AllowedPathPolicy {
    private readonly roots;
    private constructor();
    static create(allowedRoots: readonly string[]): Promise<AllowedPathPolicy>;
    resolve(filename: string, options?: AllowedPathOptions): Promise<string>;
}
/**
 * Resolve an absolute or logical path against explicit trusted roots. The caller
 * retains the logical path and resolves it for each operation; this helper does
 * not pin an open descriptor. Use ConfinedFilesystem for guarded file operations.
 */
export declare function resolveAllowedPath(filename: string, allowedRoots: readonly string[], options?: AllowedPathOptions): Promise<string>;
/** Synchronous counterpart for APIs that must open a cache synchronously. */
export declare function resolveAllowedPathSync(filename: string, allowedRoots: readonly string[], options?: AllowedPathOptions): string;

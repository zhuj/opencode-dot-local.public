/** Bounded, source-only inspection through the selected project's logical namespace. */
export declare function readSelectedFile(projectRoot: string, selected: string, limit: number, allowedSymlinkRoots?: readonly string[], signal?: AbortSignal): Promise<{
    readonly bytes: Uint8Array;
    readonly size: bigint;
    readonly physical: string;
} | null>;

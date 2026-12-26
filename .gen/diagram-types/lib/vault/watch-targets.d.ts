export interface AuthorizedWatchTarget {
    readonly physical: string;
    readonly logical: string;
    readonly directory: boolean;
}
/** Watch canonical targets explicitly; the native watcher never follows arbitrary links. */
export declare function authorizedWatchTargets(root: string, allowedRoots: readonly string[], ignored: (relative: string) => boolean, onIssue: (error: unknown) => void): Promise<AuthorizedWatchTarget[]>;

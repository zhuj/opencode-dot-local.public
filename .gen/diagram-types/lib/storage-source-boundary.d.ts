/** Metadata-only admission before opening a database; never reads or creates a source file. */
export declare function assertDatabaseSourcesDisjoint(sourceRoot: string, databasePaths: readonly string[], allowedRoots: readonly string[], sourceDirectories?: readonly string[]): Promise<void>;

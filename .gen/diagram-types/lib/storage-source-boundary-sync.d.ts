/**
 * Metadata-only preflight for synchronous SQLite hosts. A source link must not
 * turn an authored Markdown record into a database, journal, WAL, or SHM file.
 * Database paths are already authorized by the host; this check adds no roots.
 */
export declare function assertDatabaseSourcesDisjointSync(sourceRoot: string, databasePaths: readonly string[], allowedRoots: readonly string[], sourceDirectories?: readonly string[]): void;

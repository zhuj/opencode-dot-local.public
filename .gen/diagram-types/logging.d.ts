/** Timestamp a diagnostic at emission time, in milliseconds since the Unix epoch. */
export declare function withLogTimestamp<T extends object>(record: T): Omit<T, "timestamp"> & {
    timestamp: number;
};
/** Prefix human-readable diagnostics without changing any additional log arguments. */
export declare function formatLogMessage(message: string): string;

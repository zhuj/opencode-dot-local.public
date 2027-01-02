/** Timestamp a diagnostic at emission time, in milliseconds since the Unix epoch. */
export function withLogTimestamp<T extends object>(
  record: T,
): Omit<T, "timestamp"> & {
  timestamp: number;
} {
  return { ...record, timestamp: Date.now() };
}

/** Prefix human-readable diagnostics without changing any additional log arguments. */
export function formatLogMessage(message: string): string {
  return `[${Date.now()}] ${message}`;
}

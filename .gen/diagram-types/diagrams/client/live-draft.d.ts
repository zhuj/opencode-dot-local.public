/** Compare JSON-shaped draft values without depending on object key order. */
export declare function equalDraftValue(left: unknown, right: unknown): boolean;
/** Apply incoming saved data to clean fields, retaining only local edits. */
export declare function rebaseDraftValue<T>(base: T, local: T, remote: T): T;

export interface SnapshotMetadata {
    readonly id: string;
    readonly observedAt: string;
    readonly expiresAt: string;
}
export interface SnapshotLimits {
    readonly ttlMs: number;
    readonly maxSnapshots: number;
    /** Aggregate UTF-8 serialized payload accounting, not a JavaScript heap limit. */
    readonly maxSerializedBytes: number;
    readonly maxItems: number;
}
export type SnapshotRetention = {
    readonly retained: true;
    readonly metadata: SnapshotMetadata;
} | {
    readonly retained: false;
    readonly reason: "item-limit" | "byte-limit";
};
/** Short-lived, process-local immutable observations with authenticated continuation offsets. */
export declare class BoundedSnapshotStore<T> {
    private readonly now;
    readonly limits: SnapshotLimits;
    private readonly entries;
    private readonly secret;
    private bytes;
    constructor(limits: SnapshotLimits, now?: () => number);
    retain(scope: string, value: T, accounting: {
        readonly items: number;
        readonly serializedBytes: number;
        readonly observedAt: string;
    }, signal?: AbortSignal): SnapshotRetention;
    cursor(metadata: SnapshotMetadata, offset: number): string;
    /** Only the selected projection is cloned; a page never copies the entire retained collection. */
    read<R>(cursor: string, scope: string, project: (value: Readonly<T>, offset: number, metadata: SnapshotMetadata) => R, signal?: AbortSignal): R;
    clear(): void;
    private signature;
    private remove;
    private prune;
    private unavailable;
}

export interface EditorActivityClock {
    now(): number;
    timer(callback: () => void, delay: number): number;
    clearTimer(id: number): void;
}
/** Advisory leases for derived server work. Saving never waits for this channel.
 * At most one request is in flight; newer unsent hints replace older ones, so
 * a slow connection cannot reorder an old idle hint after renewed activity. */
export declare function createEditorActivityReporter(options: {
    send(modelId: string, active: boolean): Promise<void>;
    clock?: EditorActivityClock;
    quietMs?: number;
    heartbeatMs?: number;
}): {
    setModel(next: string | undefined): void;
    activity(): void;
    dispose(): void;
};

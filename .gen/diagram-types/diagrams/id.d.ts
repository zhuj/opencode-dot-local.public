interface RandomSource {
    randomUUID?: () => string;
    getRandomValues?: (bytes: Uint8Array) => Uint8Array;
}
/** UUIDs shared by the browser, query workers, and host-side query runner. */
export declare function createUuid(cryptoApi?: RandomSource | undefined): string;
export {};

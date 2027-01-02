export interface Utf8Excerpt {
    readonly text: string;
    readonly byteLength: number;
    readonly truncated: boolean;
}
/** Bound emitted UTF-8 bytes without splitting characters or stripping authored U+FFFD. */
export declare function utf8Excerpt(source: Uint8Array, maxBytes: number): Utf8Excerpt;

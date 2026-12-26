/** Hash the entire typed identity; labels, iteration order, and punctuation never determine identity. */
export declare function exportSymbol(modelId: string, kind: string, id: string, occurrenceId?: string): string;
export declare const compare: (a: string, b: string) => number;
export declare const byteLength: (text: string) => number;
/** Mermaid entity escapes, not raw HTML; escape delimiters before grammar-specific interpolation. */
export declare function labelText(value: unknown): string;
export declare function quoted(value: unknown): string;
/** Identifier-only positions (ER members and class signatures) cannot accept quoted free text. */
export declare function identifierText(value: string): string;
export declare const textLine: (value: unknown) => string;
export declare const jsonText: (value: unknown) => string;

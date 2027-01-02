import type { AnyExtension } from "@tiptap/core";
export declare const markdownVisualLimit = 100000;
export declare function markdownExtensions(): AnyExtension[];
/** Compare Markdown meaning before exposing rich edits, excluding purely syntactic whitespace. */
export declare function markdownSemantics(source: string): unknown;
export declare function markdownVisualEligibility(source: string): {
    allowed: boolean;
    reason?: string;
};
/** Browsing, previewing and entering rich mode never normalize an unedited source. */
export declare class MarkdownDraft {
    private source;
    private richBaseline?;
    constructor(source: string);
    get value(): string;
    replaceSource(source: string): void;
    enterVisual(document: unknown): void;
    visualEdit(document: unknown, markdown: string): string;
}
/** Only content fields have Markdown semantics; opaque metadata and identity strings stay literal. */
export declare function isMarkdownProperty(key: string, value: unknown): value is string;

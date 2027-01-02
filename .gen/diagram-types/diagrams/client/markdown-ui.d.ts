import "./markdown-ui.css";
export declare function markdownElement(markdown: string, label?: string): HTMLElement;
export { isMarkdownProperty } from "./markdown-state.js";
export interface MarkdownEditor {
    element: HTMLElement;
    refresh(): void;
    destroy(): void;
}
/** The textarea remains the form's exact source of truth and honors its native read-only/disabled state. */
export declare function markdownEditor(textarea: HTMLTextAreaElement, label?: string): MarkdownEditor;

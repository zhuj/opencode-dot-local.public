import "./jq-editor.css";
export type JqEditorValidation = {
    state: "idle" | "checking" | "valid";
    message?: string;
} | {
    state: "error";
    message: string;
};
export interface JqEditorOptions {
    label: string;
    value: string;
    help: string;
    placeholder?: string;
    rows?: number;
    readOnly?: boolean;
    onChange?(value: string): void;
    /** Validate with the host's authoritative evaluator, never a syntax heuristic. */
    onValidate?(): void;
}
export interface JqEditor {
    element: HTMLDivElement;
    input: HTMLTextAreaElement;
    setValidation(validation: JqEditorValidation): void;
    focus(): void;
}
/** A small raw-text editor; evaluation and cancellation remain owned by its host. */
export declare function createJqEditor(options: JqEditorOptions): JqEditor;
/** A combined graph preview validates the exact program that Apply will execute. */
export declare function setJqEditorValidation(root: HTMLElement, validation: JqEditorValidation): void;

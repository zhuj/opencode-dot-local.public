import { type MarkdownIcon } from "./markdown-icons.js";
export declare function markdownButton(label: string, icon: MarkdownIcon): HTMLButtonElement;
/** Keep the mode switch in its own tab order and give formatting only the remaining width. */
export declare function markdownToolbar(id: string, groups: HTMLButtonElement[][]): {
    tools: HTMLDivElement;
    close: () => void;
    setDisabled: (button: HTMLButtonElement, disabled: boolean) => void;
    destroy: () => void;
};

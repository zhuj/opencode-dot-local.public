import "./editor-actions.css";
export interface EditorAction {
    id: string;
    label: string;
    group: string;
    run(): void | Promise<unknown>;
    disabled?: boolean;
    description?: string;
    keywords?: string;
    shortcut?: string;
    danger?: boolean;
}
/** Shared by the command search and contextual menus; names and handlers have one owner. */
export declare function matchingEditorActions(actions: EditorAction[], query: string): EditorAction[];
export declare class EditorActionsDialog {
    private readonly context;
    private readonly dialog;
    private readonly input;
    private readonly results;
    private readonly scope;
    private readonly status;
    private returnFocus?;
    private signature;
    private pendingAction?;
    constructor(context: {
        actions(): EditorAction[];
        scope(): string;
        identity(): string;
        invoke(id: string): void;
    });
    get open(): boolean;
    show(query?: string, returnFocus?: HTMLElement | SVGElement): void;
    close(): void;
    refresh(): void;
    private render;
}

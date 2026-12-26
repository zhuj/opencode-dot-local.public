import type { EditorAction } from "./editor-actions.js";
export interface ViewTreeMenuOptions {
    x: number;
    y: number;
    returnFocus: HTMLElement;
    resolveReturnFocus?(): HTMLElement | undefined;
    title: string;
    invoke(id: string): void;
}
export type ViewTreeMenuOpener = (items: EditorAction[], options: ViewTreeMenuOptions) => () => void;
interface ViewTreeMenuContext {
    identity(): string;
    name(viewId: string): string | undefined;
    actions(viewId: string): EditorAction[];
    openMenu: ViewTreeMenuOpener;
    notify(message: string): void;
    report(error: unknown): void;
}
/** Tree navigation stays local; only an explicit Open command changes the active view. */
export declare class ViewTreeContextMenu {
    private readonly host;
    private readonly ctx;
    private current?;
    constructor(host: HTMLElement, ctx: ViewTreeMenuContext);
    decorate(item: HTMLElement): void;
    refresh(): void;
    close(): void;
    private item;
    private open;
}
export {};

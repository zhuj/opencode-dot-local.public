import "./layout-progress.css";
export interface LayoutProgressOptions {
    label: string;
    onCancel?: () => void;
    delayMs?: number;
    /** A borderless indicator for opening models/views; layouts retain their card. */
    appearance?: "card" | "plain";
    /** Retire only this activity when its navigation is cancelled or replaced. */
    signal?: AbortSignal;
}
export interface LayoutProgressUpdate {
    label?: string;
    /** Actual worker counts only. Omit a value, or pass null, for indeterminate progress. */
    progress?: {
        completed: number;
        total: number;
    } | null;
    /** Set false before saving: cancellation cannot undo a commit already in progress. */
    cancellable?: boolean;
}
export interface LayoutProgress {
    update(value: string | LayoutProgressUpdate): void;
    finish(): void;
    dispose(): void;
}
/**
 * Pass the stable wrapper around the rendered view, not the element whose
 * children the renderer replaces. The overlay is a sibling of that content.
 */
export declare function createLayoutProgress(host: HTMLElement, options: LayoutProgressOptions): LayoutProgress;

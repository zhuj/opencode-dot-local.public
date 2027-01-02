export interface ConfirmActionOptions {
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    cancelLabel?: string;
    preview?: HTMLElement;
}
/**
 * Shared replacement for window.confirm: resolves true only when the user
 * explicitly confirms. Esc, backdrop click, and Cancel all resolve false,
 * and a second request while one is open resolves false instead of stacking
 * a dialog the user may not be able to distinguish from the first.
 */
export declare function confirmAction(options: ConfirmActionOptions): Promise<boolean>;

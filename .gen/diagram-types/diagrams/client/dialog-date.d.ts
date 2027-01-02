export type DialogDateKind = "date" | "date-time" | "date-or-time";
export type DialogDateResult = {
    readonly kind: "blank";
} | {
    readonly kind: "invalid";
} | {
    readonly kind: "value";
    readonly value: string;
};
export declare function schemaDialogDateKind(schema: Readonly<Record<string, unknown>>): DialogDateKind | undefined;
export declare function checkDialogDate(value: string, kind: DialogDateKind): boolean;
export declare function formatDialogDate(value: string): string;
/** For existing local-time readouts: keep the user's clock time and show its timezone. */
export declare function formatDialogLocalTime(value: string | number): string;
export declare function parseDialogDate(input: string, kind: DialogDateKind): DialogDateResult;
export declare function dialogDateHint(kind: DialogDateKind): string;
export declare function dialogDateError(kind: DialogDateKind): string;
export declare function configureDialogDate(control: HTMLInputElement, kind: DialogDateKind, value: string): void;
/** The picker is only a projection of the one editable value; it never submits. */
export declare function withDialogDatePicker(control: HTMLElement, label?: string): HTMLElement;

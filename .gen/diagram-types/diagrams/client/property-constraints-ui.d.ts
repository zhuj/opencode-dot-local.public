import type { PropertySpec, Scalar } from "../contracts.js";
import { type DialogDateKind, type DialogDateResult } from "./dialog-date.js";
export declare function propertyDialogDateKind(property: PropertySpec): DialogDateKind | undefined;
export declare function readPropertyDialogDate(input: string, kind: DialogDateKind): DialogDateResult;
interface PropertyDateReading {
    readonly value: Scalar | undefined;
    readonly invalidInput?: string;
}
/** Invalid text belongs to the form, not to the persisted date or its rebase baseline. */
export declare function bindPropertyDialogDate(control: Pick<HTMLInputElement, "value" | "setCustomValidity" | "addEventListener">, { kind, value, invalidInput }: PropertyDateReading & {
    readonly kind: DialogDateKind;
}): () => PropertyDateReading;
export declare function applyPropertyConstraints(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, property: PropertySpec, dialogDate?: DialogDateKind): string;
export {};

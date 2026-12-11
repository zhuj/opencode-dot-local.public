import type { AssertionAnnotation, AssertionValue } from "../../subsystems/semantics/contracts.ts";
import { type IdentityChoice } from "./identity-picker-model.js";
import "./assertion-ui.css";
export declare function assertionValueText(value: AssertionValue, label?: (reference: string) => string, inDialog?: boolean): string;
export declare function assertionDetails(annotation?: AssertionAnnotation, label?: (reference: string) => string, inDialog?: boolean): HTMLElement;
interface AssertionEditorOptions {
    title: string;
    initial?: AssertionAnnotation;
    references: IdentityChoice[];
    predicates: {
        id: string;
        label: string;
    }[];
    save(annotation: AssertionAnnotation | null): Promise<boolean>;
}
/** Editing metadata is explicit and atomic; review state never invokes a workflow action. */
export declare function openAssertionEditor(options: AssertionEditorOptions): void;
export {};

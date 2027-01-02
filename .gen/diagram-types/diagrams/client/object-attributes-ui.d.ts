import type { ModelDocument, Operation, Profile } from "../contracts.js";
import { type AttributeTarget, type ObjectAttributePatch } from "./object-attribute-edits.js";
import "./object-attributes-ui.css";
export interface ObjectAttributesContext {
    getDocument(): ModelDocument;
    getProfile(): Profile;
    /** The caller submits against the snapshot captured when this dialog opens. */
    apply(operations: Operation[]): Promise<void>;
    /** Guarded source-record update; preserves its body and all unrelated header fields. */
    saveNativeAttributes?(entityId: string, attributes: ObjectAttributePatch): Promise<void>;
    report(message: string, error?: unknown): void;
    openSource?(entityId: string): void | Promise<void>;
}
export interface AttributeDialog {
    close(): void;
}
export declare function openObjectAttributes(context: ObjectAttributesContext, target: AttributeTarget): AttributeDialog;
export declare function openFlexCardTypes(context: ObjectAttributesContext): AttributeDialog;

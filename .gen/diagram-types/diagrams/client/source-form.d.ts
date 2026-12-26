import type { IdentityProvider } from "./identity-picker-model.js";
import { type SourceDraft, type SourceField } from "./source-form-schema.js";
export declare function readSourceDateField(field: SourceField, input: string): {
    readonly message: string;
} | {
    readonly value: string | null | undefined;
};
export declare function checkRequired(field: SourceField, value: unknown): string | undefined;
/** Remove source keys before writing any destinations: adjacent rows can share both. */
export declare function shiftSourceArrayDrafts<T>(drafts: Map<string, T>, path: string, removed: number): void;
export declare class SourceForm {
    private schema;
    private original?;
    private readOnly;
    private referenceProvider?;
    readonly fields: HTMLFieldSetElement;
    readonly advanced: HTMLDetailsElement;
    readonly header: HTMLTextAreaElement;
    private readonly rawNotice;
    private readonly invalid;
    private readonly excludedGroups;
    private readonly checks;
    private readonly arrayFields;
    private readonly now;
    private draft;
    private rawBaseline?;
    private busy;
    private rawError;
    private conditionState;
    private fieldNumber;
    private readonly referenceNames;
    constructor(schema: SourceDraft, initial: SourceDraft, original?: SourceDraft | undefined, readOnly?: boolean, referenceProvider?: ((type: string) => IdentityProvider) | undefined);
    focus(): void;
    replace(value: SourceDraft, baseline?: SourceDraft | undefined): string | undefined;
    /** Incoming committed values become the baseline; only unsaved edits stay local. */
    rebase(latest: SourceDraft, readOnly?: boolean, schema?: SourceDraft): void;
    updateSchema(schema: SourceDraft): void;
    setBusy(busy: boolean): void;
    parse(): SourceDraft;
    /**
     * A blank required+nullable field saves as an explicit null. Enabled check
     * fields and array parents cover scalars and list cells; the described
     * field tree covers object groups, whose own field has no single control.
     * Parents are materialized before children so an absent nullable group
     * becomes null instead of a created empty object.
     */
    private materializeNullableRequired;
    repairInput(): string;
    get inputBaseline(): SourceDraft | undefined;
    private readRaw;
    private updateValidity;
    private writeRaw;
    private writeHeader;
    private render;
    private set;
    private renderField;
    private group;
    private control;
    private focusArrayAdd;
    private focusArrayCell;
    private registerArrayCell;
    private arrayItemControl;
    private arrayEditor;
    private select;
    private multiRelation;
    private scalar;
    private jsonControl;
}

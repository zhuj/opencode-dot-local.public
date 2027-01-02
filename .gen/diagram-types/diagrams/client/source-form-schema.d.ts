export type SourceDraft = Record<string, unknown>;
type Schema = Readonly<SourceDraft>;
interface BranchChoice {
    value: unknown;
    description?: string;
}
export interface SourceTarget {
    type: string;
    /** Every endpoint type for typed envelope targets (e.g. progress dependencies). */
    targetTypes?: string[];
    cardinality: "one" | "many";
    ids: string[];
    truncated: boolean;
}
export interface SourceField {
    path: string[];
    schema: Schema;
    kind?: string;
    required: boolean;
    immutable: boolean;
    immutableReason?: string;
    nullable: boolean;
    readonly dateAllowsEmpty?: boolean;
    value: unknown;
    choices?: unknown[];
    branches?: BranchChoice[];
    target?: SourceTarget;
    children?: SourceField[];
}
/** A required JSON key can still permit a blank/null value in the form. */
export declare const sourceFieldRequiresValue: (field: Pick<SourceField, "required" | "nullable">) => boolean;
export declare function isSourceDraft(value: unknown): value is SourceDraft;
export declare function getSourceValue(value: unknown, path: readonly string[]): unknown;
export declare function setSourceValue(draft: SourceDraft, path: readonly string[], value: unknown): SourceDraft;
export declare function newSourceDraft(schema: Schema, now?: string, generateId?: () => string): SourceDraft;
/** Canonical server values never enter an editable field or its JSON buffer. */
export declare function sourceInputValue(schema: Schema, value: SourceDraft): SourceDraft;
export declare function firstManagedSourceField(schema: Schema, value: SourceDraft): string | undefined;
export declare function firstImmutableSourceChange(schema: Schema, original: SourceDraft, draft: SourceDraft): string | undefined;
export declare function describeSourceFields(schema: Schema, draft: SourceDraft): SourceField[];
export declare function describeSourceForm(schema: Schema, draft: SourceDraft): {
    fields: SourceField[];
    conditionState: string;
};
/**
 * Describe one array item against the root schema. Object items carry every
 * declared subfield (a table template), scalar items carry no children.
 * Returns undefined when the items schema cannot be resolved unambiguously,
 * so callers can fall back to a raw JSON editor.
 */
export declare function describeSourceArrayItems(schema: Schema, draft: SourceDraft, field: SourceField): SourceField | undefined;
export declare function scaffoldSourceArrayItem(schema: Schema, field: SourceField, index: number, now?: string): unknown;
export declare function enableSourceGroup(draft: SourceDraft, root: Schema, field: SourceField, now?: string): SourceDraft;
export declare function selectSourceBranch(draft: SourceDraft, root: Schema, field: SourceField, value: unknown, now?: string): SourceDraft;
export {};

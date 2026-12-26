import { type ModelDocument, type ObjectAttributes, type Operation, type Profile } from "../contracts.js";
export interface AttributeTarget {
    kind: "entity" | "relationship";
    id: string;
}
/** Omitted fields are preserved; null deliberately clears only the named field. */
export type ObjectAttributePatch = {
    [Key in keyof ObjectAttributes]?: Exclude<ObjectAttributes[Key], undefined> | null;
};
export declare function parseObjectAttributePatch(input: unknown): ObjectAttributePatch;
/** Replace explicitly supplied fields against the dialog's captured, guarded snapshot. */
export declare function objectAttributeOperations(document: ModelDocument, profile: Profile, target: AttributeTarget, input: unknown): Operation[];
/** Registry edits preserve every existing card; incompatible schema changes are rejected. */
export declare function flexCardTypeOperations(document: ModelDocument, profile: Profile, input: unknown): Operation[];

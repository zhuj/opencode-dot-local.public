import type { TypeOrigin } from "../contracts.js";
interface NamedType extends TypeOrigin {
    id: string;
    label: string;
    description?: string;
}
export interface TypeSelectOptions {
    kind: "node" | "edge" | "view";
    prefix?: string;
    fallbackSystemLabel?: string;
}
export interface TypeChoiceGroup {
    path: [string, string];
    types: NamedType[];
}
/** Catalog hierarchy is kind → subsystem → title, not inferred type inheritance. */
export declare function typeChoiceGroups(types: readonly NamedType[], options: TypeSelectOptions): TypeChoiceGroup[];
/** Native groups remain useful without enhancement; IDs and original type titles are preserved. */
export declare function typeSelectOptions(types: readonly NamedType[], options: TypeSelectOptions): HTMLOptGroupElement[];
export {};

import type { ViewType } from "../contracts.js";
import type { HelpContent } from "../type-help.js";
/** Group a large preset catalog without changing its stable IDs or saved view type. */
export declare function viewTypeOptions(types: readonly ViewType[]): (HTMLOptionElement | HTMLOptGroupElement)[];
export declare function purposeViewChoices(types: readonly ViewType[]): {
    label: string;
    typeId?: string;
    help: string;
}[];
export declare function viewTypeHelp(type: ViewType | undefined): HelpContent;

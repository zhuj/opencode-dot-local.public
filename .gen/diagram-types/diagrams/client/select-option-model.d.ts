/** Search names, never IDs, descriptions or hierarchy labels. */
export declare function optionNameMatches(title: string, query: string): boolean;
export interface NamedSelectOption {
    index: number;
    value: string;
    title: string;
    detail?: string;
    path: string[];
    disabled: boolean;
}
export declare function matchingSelectOptions(options: readonly NamedSelectOption[], query: string): NamedSelectOption[];
/** Snapshot actual options on open; owners may replace them or assign .value directly. */
export declare function readSelectOptions(select: HTMLSelectElement): NamedSelectOption[];

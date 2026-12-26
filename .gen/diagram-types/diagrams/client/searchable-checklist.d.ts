import "./searchable-checklist.css";
export interface ChecklistOption {
    value: string;
    title: string;
    path?: readonly string[];
    detail?: string;
}
export interface SearchableChecklistOptions {
    label: string;
    options: readonly ChecklistOption[];
    value: readonly string[];
    onChange(value: string[]): void;
}
export interface SearchableChecklist {
    element: HTMLElement;
    value(): string[];
}
/** Native checkbox selection persists independently of the filtered, paged list. */
export declare function createSearchableChecklist(settings: SearchableChecklistOptions): SearchableChecklist;

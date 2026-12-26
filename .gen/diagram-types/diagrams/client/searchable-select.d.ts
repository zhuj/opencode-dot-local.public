import "./searchable-select.css";
/**
 * Keep the native select as the public control and selected-value display. Only
 * its popup is enhanced, so direct .value assignments, labels, disabled fieldsets,
 * form serialization and existing change handlers retain native semantics.
 */
export declare function enhanceSearchableSelect(select: HTMLSelectElement): HTMLSelectElement;

import type { ModelSnapshot, Profile, ViewFilter, ViewSource } from "../contracts.js";
import "./dynamic-view-ui.css";
type ValueKind = "text" | "number" | "boolean" | "null";
interface ConditionDraft {
    field: ViewFilter["field"];
    operator: ViewFilter["operator"];
    path: string[];
    value: string;
    valueKind: ValueKind;
    caseSensitive?: boolean;
    builderBackup?: ViewFilter;
    expressionDraft?: string;
    previousExpression?: string;
}
interface SourceDraft {
    id: string;
    name: string;
    viewTypeId: string;
    nodeFilters: ConditionDraft[];
    edgeFilters: ConditionDraft[];
    expression: string;
    custom: boolean;
    enabled: boolean;
    recipe?: ViewSource["recipe"];
    previousExpression?: string;
}
export type ViewFilterMode = "select" | "visible";
export interface TransientViewFilter {
    sources: ViewSource[];
    mode: ViewFilterMode;
}
export interface ViewFilterResult {
    modelId: string;
    viewId: string;
    checksum: string;
    nodeIds: string[];
    edgeIds: string[];
    contextNodeIds: string[];
    mode: ViewFilterMode;
    /** Visible backing relationships for label joins; excluded from matched-object selection. */
    contextEdgeIds?: string[];
}
export interface DynamicViewDialog {
    close(): void;
}
export declare function flexCardPredicate(type: string, filter?: ViewFilter): string;
/** One-way, exact compiler conversion; the retained builder remains recoverable. */
export declare function conditionDraftToJq(draft: ConditionDraft): void;
/** Copy only the query body: view-type scoping and validation stay in the shared compiler. */
export declare function sourceDraftToJq(draft: SourceDraft): void;
/** Keep editing state separate from persisted scalars and exact property-key paths. */
export declare function viewSourceDraft(source: ViewSource): SourceDraft;
export declare function viewSourceFromDraft(draft: SourceDraft): ViewSource;
interface SourcesDialogOptions {
    profile: Profile;
    snapshot: ModelSnapshot;
    viewId: string;
    viewName: string;
    sources: readonly ViewSource[];
    saveLabel?: string;
    save(sources: ViewSource[]): Promise<boolean> | boolean;
}
export declare function openViewSourcesDialog(options: SourcesDialogOptions): DynamicViewDialog;
interface FilterDialogOptions {
    profile: Profile;
    snapshot: ModelSnapshot;
    viewId: string;
    quick?: {
        text?: string;
        type?: string;
        kind?: "node" | "edge";
    };
    value: TransientViewFilter;
    apply(value: TransientViewFilter): Promise<boolean> | boolean;
    clear(): void;
}
export declare function openViewFilterDialog(options: FilterDialogOptions): DynamicViewDialog;
export {};

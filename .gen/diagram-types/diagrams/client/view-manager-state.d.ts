import type { DiagramView, ModelSnapshot, Operation, Profile, ViewLayoutSettings, ViewSummary } from "../contracts.js";
export interface ManagedView extends ViewSummary {
    systemId: string;
    systemLabel: string;
    typeLabel: string;
    category: string;
    parentName: string;
    dynamic: boolean;
    sourceCount: number;
    enabledSourceCount: number;
    layout: ViewLayoutSettings;
}
export interface ViewGroup {
    id: string;
    label: string;
    views: ManagedView[];
}
export interface ViewHierarchyRow {
    view: ManagedView;
    depth: number;
    parentId?: string;
    hasChildren: boolean;
    matches: boolean;
}
export interface ViewHierarchy {
    rows: ViewHierarchyRow[];
    matchCount: number;
}
export interface ViewPropertyDraft {
    name: string;
    viewTypeId: string;
    caption: string;
    direction: string;
    arrangement: string;
    spacing: string;
    routingSpace: string;
}
export declare const viewDirectionOptions: readonly [readonly ["", "Automatic"], readonly ["right", "Left → right"], readonly ["left", "Right → left"], readonly ["down", "Top → bottom"], readonly ["up", "Bottom → top"]];
export declare function viewLayoutLabel(layout: ViewLayoutSettings): string;
/** Deleting a view removes only its occurrences/layout; child views remain independent. */
export declare function viewDeletionConfirmation(snapshot: ModelSnapshot, viewId: string, discardChanges?: boolean): string;
/** A general view can contain several subsystems, so it has no single owner. */
export declare function managedViews(snapshot: ModelSnapshot, profile: Profile): ManagedView[];
export declare function groupManagedViews(views: readonly ManagedView[], query?: string): ViewGroup[];
/** Parentage crosses subsystem boundaries. Search retains the paths to matching views. */
export declare function hierarchyManagedViews(views: readonly ManagedView[], query?: string): ViewHierarchy;
export declare function viewPropertyDraft(view: DiagramView): ViewPropertyDraft;
export declare function sameViewPropertyDraft(a: ViewPropertyDraft, b: ViewPropertyDraft): boolean;
/** Save only edited fields; unrelated live changes and advanced layout settings survive. */
export declare function viewPropertyOperations(base: ModelSnapshot, latest: ModelSnapshot, viewId: string, draft: ViewPropertyDraft, profile: Profile): Operation[];

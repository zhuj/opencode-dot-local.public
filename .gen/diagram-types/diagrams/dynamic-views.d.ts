import { type DiagramView, type ModelDocument, type Operation, type Profile, type ViewSourceRetention, type ViewSourceSelection } from "./contracts.js";
export declare function viewSourceRefreshIds(operations: readonly Operation[]): string[];
/** Raw retained memberships can be merged only for commands confined to source rules/results. */
export declare function sourceOnlyViewIds(operations: readonly Operation[]): string[];
/** Geometry edits replace only observed placements, just like a bulk layout update. */
export declare function hiddenSourcePreservingViewIds(operations: readonly Operation[]): string[];
/** A manual edge owns its endpoints, even if a source originally supplied their placement. */
export declare function normalizeViewSourceMembership(view: DiagramView, retained?: ViewSourceRetention): void;
/** Explicit inclusion adopts existing generated placements without moving or duplicating them. */
export declare function promoteViewSourceMembers(view: DiagramView, entityIds: ReadonlySet<string>, relationshipIds: ReadonlySet<string>): void;
/** Derive ordinary membership from independent sources; never change semantic objects or surviving geometry. */
export declare function reconcileViewSources(document: ModelDocument, profile: Profile, viewId: string, selection: ViewSourceSelection, retained?: ViewSourceRetention): {
    view: DiagramView;
    changed: boolean;
};
/** No revision change here: a service can skip storage entirely for an identical derived result. */
export declare function reconcileDynamicViews(document: ModelDocument, profile: Profile, selections: ReadonlyMap<string, ViewSourceSelection>, retainedViews?: Readonly<Record<string, ViewSourceRetention>>): {
    document: ModelDocument;
    changed: boolean;
    viewIds: string[];
};

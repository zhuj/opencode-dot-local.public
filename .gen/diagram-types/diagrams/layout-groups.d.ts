import type { Bounds, DiagramDisplayOptions, ModelDocument, Profile } from "./contracts.js";
export declare const groupEncloses: (outer: Bounds, inner: Bounds, tolerance?: number) => boolean;
export interface LayoutGroup {
    occurrenceId: string;
    entityId: string;
    bounds: Bounds;
    contentBounds: Bounds;
    directMemberIds: readonly string[];
    memberIds: readonly string[];
}
export interface LayoutGroupRegion {
    /** Stable membership signature, including every owner of a shared member. */
    id: string;
    groupIds: readonly string[];
    nodeIds: readonly string[];
    /** Undefined is the ungrouped canvas; a zero-sized intersection cannot fit. */
    bounds?: Bounds;
}
export interface LayoutGroups {
    groups: ReadonlyMap<string, LayoutGroup>;
    fixedGroupIds: ReadonlySet<string>;
    memberGroupIds: ReadonlyMap<string, readonly string[]>;
    regions: readonly LayoutGroupRegion[];
    blockedNodeIds: ReadonlySet<string>;
    warnings: readonly string[];
    complete: boolean;
    workUnits: number;
}
/** Intersections retain all aggregation memberships instead of choosing an owner. */
export declare function intersectGroupBounds(bounds: readonly Bounds[]): Bounds | undefined;
/** Freeze original appearance pairing before a planner moves any member.
 * Canonical source facts remain authoritative. The shared frame projection may
 * additionally retain unowned geometric contents of a native group shell; that
 * is a view constraint only and is never written as source membership. */
export declare function resolveLayoutGroups(document: ModelDocument, profile: Profile, viewId: string, display?: DiagramDisplayOptions, controls?: {
    workLimit?: number;
    check?(): void;
}): LayoutGroups;

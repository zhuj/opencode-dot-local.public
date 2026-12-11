import type { Bounds, DiagramDisplayOptions, DiagramView, EdgeOccurrence, ModelDocument, NodeOccurrence, NodeType, Profile, Properties } from "./contracts.js";
export declare function isContainerType(type: NodeType | undefined, fallbackSystemId?: string): boolean;
export declare const bodiesOverlap: (a: Bounds, b: Bounds) => boolean;
export interface ContainerFacts {
    containers: Set<string>;
    links: Map<string, Set<string>>;
    members: Map<string, Set<string>>;
}
export declare function containerFacts(document: ModelDocument, profile: Profile): ContainerFacts;
/** Per-snapshot occurrence assignment. Rebuild after geometry or hints change;
 * keeping it local avoids stale identity caches when the editor moves a card. */
export declare class ContainerOccurrenceIndex {
    private readonly check?;
    readonly facts: ContainerFacts;
    private readonly direct;
    private readonly descendants;
    private readonly containerIds;
    constructor(document: ModelDocument, profile: Profile, view: DiagramView, facts?: ContainerFacts, check?: ((work: number) => void) | undefined);
    members(containerOccurrenceId: string, visibleIds?: ReadonlySet<string>, check?: ((work: number) => void) | undefined): string[];
    movement(containerOccurrenceId: string, visibleIds?: ReadonlySet<string>, check?: ((work: number) => void) | undefined): string[];
}
/** Resolve one appearance per source membership; duplicates can override the spatial/default choice. */
export declare function containerMemberOccurrences(document: ModelDocument, profile: Profile, view: DiagramView, containerOccurrenceId: string, visibleIds?: ReadonlySet<string>, facts?: ContainerFacts, index?: ContainerOccurrenceIndex): string[];
/** Geometry-only movement follows assigned visible appearances, including nested containers once. */
export declare function containerMovementOccurrences(document: ModelDocument, profile: Profile, view: DiagramView, containerOccurrenceId: string, visibleIds?: ReadonlySet<string>, facts?: ContainerFacts, index?: ContainerOccurrenceIndex): string[];
/** Global member area without occurrence membership; see viewGroupFrames for populated frames. */
export declare function containerContentBounds(type: NodeType, bounds: Bounds, fallbackSystemId?: string, display?: DiagramDisplayOptions, properties?: Readonly<Properties>): Bounds;
export interface ViewGroupFrame {
    occurrenceId: string;
    bounds: Bounds;
    header: Bounds;
    content: Bounds;
    reserved: Bounds[];
    nativeContainer: boolean;
    /** Canonically assigned visible descendants wholly inside this appearance. */
    members: string[];
    directMembers: string[];
    /** Geometry only; callers must explicitly opt into a native-shell fallback. */
    enclosed: string[];
    /** Unowned occurrences fully enclosed by a native group/pool/lane shell. */
    geometricMembers: string[];
    /** Canonical members plus the conservative native-shell fallback and its descendants. */
    effectiveMembers: string[];
}
export interface GroupFrameControls {
    /** Incremental work charges; callers may throw to stop bounded resolution. */
    check?: (work: number) => void;
    index?: ContainerOccurrenceIndex;
}
/** A semantic owner becomes a painted frame when it actually encloses a member.
 * Native group/pool/lane shells remain frames when empty. This never changes
 * membership, source types, bounds, or occurrence assignments. */
export declare function viewGroupFrames(document: ModelDocument, profile: Profile, view: DiagramView, display?: DiagramDisplayOptions, visibleIds?: ReadonlySet<string>, controls?: GroupFrameControls): Map<string, ViewGroupFrame>;
/** All applicable canonical ancestors; multiple memberships stay explicit. */
export declare function groupFrameAncestors(frames: ReadonlyMap<string, ViewGroupFrame>, occurrenceId: string): ViewGroupFrame[];
/** A membership link is implicit only in the actual containing owner occurrence. */
export declare function isContainedMembershipEdge(sourceId: string, targetId: string, owner: "source" | "target" | undefined, hasMember: (ownerId: string, memberId: string) => boolean): boolean;
export declare function visibleViewEdges(document: ModelDocument, profile: Profile, view: DiagramView, frames: ReadonlyMap<string, ViewGroupFrame>): EdgeOccurrence[];
/** Owner-to-descendant body edges attach to the visible title region. Explicit
 * named ports are resolved first by callers and retain their original anchors. */
export declare function groupEndpointBounds(frame: (Pick<ViewGroupFrame, "header" | "members"> & Partial<Pick<ViewGroupFrame, "effectiveMembers">>) | undefined, counterpartOccurrenceId: string): Bounds | undefined;
export interface LayerNode extends Bounds {
    id: string;
    entityId: string;
    container: boolean;
    linkedIds: readonly string[];
}
export interface MembershipConnector {
    memberId: string;
    path: string;
    arrow: string;
}
/** Local coordinates of a read-only member → container overlay, without creating an editable edge. */
export declare function membershipConnectors(container: Bounds, members: readonly (Bounds & {
    id: string;
})[], rail?: boolean): MembershipConnector[];
/** Stable partial order. Container/container ties use area then ID, so cyclic source links cannot cycle paint order. */
export declare function orderContainerLayers<T extends LayerNode>(nodes: readonly T[]): T[];
export declare function orderedViewNodes(document: ModelDocument, profile: Profile, view: DiagramView, frames?: ReadonlyMap<string, ViewGroupFrame>, index?: ContainerOccurrenceIndex): NodeOccurrence[];

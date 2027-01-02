import type { DomainEdge, DomainNode, FlexCard, FlexCardType, ObjectMetadata, ObjectTags } from "../subsystems/domain-objects/contracts.ts";
import type { AssertionAnnotation } from "../subsystems/semantics/contracts.ts";
export type { FlexCard, FlexCardType, JsonValue, ObjectAttributes, ObjectMetadata, ObjectTags, } from "../subsystems/domain-objects/contracts.ts";
import type { DocumentationLink, NotationEdge, NotationNode, NotationVocabulary, PortSemantics, Properties, PropertySpec, SystemPin } from "../subsystems/base/notation.ts";
export type { DocumentationLink, Properties, PropertySpec, Scalar, SystemPin, UniversalRelationshipKind, } from "../subsystems/base/notation.ts";
export declare function isDocumentationUrl(url: string): boolean;
export interface PortDefinition extends PortSemantics {
    side: "left" | "right" | "top" | "bottom";
    offset?: number;
}
export type NodeShape = "rounded" | "rect" | "diamond" | "ellipse" | "hexagon" | "octagon" | "parallelogram" | "cylinder" | "document" | "component" | "event" | "junction" | "group";
export type EdgeMarker = "none" | "open-arrow" | "arrow" | "triangle" | "diamond" | "diamond-filled" | "circle" | "circle-filled";
export interface TypeOrigin {
    systemId?: string;
    systemLabel?: string;
    localTypeId?: string;
    sourceKind?: "dot-local";
}
export interface NodeType extends TypeOrigin, Omit<NotationNode, "ports" | "special"> {
    shape: NodeShape;
    color: string;
    fill?: string;
    group?: string;
    icon?: string;
    special?: "view" | "annotation";
    ports?: PortDefinition[];
}
export interface EdgeType extends TypeOrigin, NotationEdge {
    /** Resolved native source ownership, supplied by the source registry rather than inferred from paint. */
    containment?: "source" | "target";
    color?: string;
    group?: string;
    lineStyle?: "solid" | "dashed" | "dotted";
    sourceMarker?: EdgeMarker;
    targetMarker?: EdgeMarker;
}
export interface Profile extends Omit<NotationVocabulary, "nodeTypes" | "edgeTypes"> {
    nodeTypes: NodeType[];
    edgeTypes: EdgeType[];
    /** Resolved vocabulary versions in a composed model profile. */
    systems?: SystemPin[];
    /** Optional projection presets. General is always available and unrestricted. */
    viewTypes?: ViewType[];
}
export interface ViewType extends TypeOrigin {
    id: string;
    label: string;
    description?: string;
    /** Purpose and renderer are independent from semantic membership restrictions. */
    purpose?: string;
    renderer?: "graph" | "estimation" | "planning" | "use-case" | "data-type" | "class" | "sequence" | "er" | "table" | "matrix" | "kanban" | "swimlanes";
    interaction?: "freeform" | "hierarchy" | "calendar" | "compartments" | "ordered" | "rows" | "lanes";
    /** Presentation category and authoritative reading for this projection. */
    group?: string;
    documentation?: DocumentationLink[];
    nodeTypes?: string[];
    edgeTypes?: string[];
}
export type Entity = DomainNode<PortDefinition>;
export type Relationship = DomainEdge;
export interface Point {
    x: number;
    y: number;
}
export interface Bounds extends Point {
    width: number;
    height: number;
}
export interface NodeOccurrence extends Bounds {
    id: string;
    entityId: string;
}
export type EdgeRouting = "smooth" | "polyline" | "orthogonal-rounded";
export interface EdgeLabelPlacement {
    /** Index of the original route run, including the source and target anchors. */
    segment: number;
    /** With curve basis, the fraction of visible arc length in that run. */
    ratio: number;
    /** Signed perpendicular offset in diagram units. */
    offset: number;
    /** Omission retains the legacy unrounded polyline basis. */
    basis?: "curve";
}
export interface EdgeLabelAppearance {
    /** Omit to inherit the view caption without changing the shared relationship. */
    mode?: "hidden" | "label" | "type";
    position?: "auto" | "auto-horizontal" | "auto-follow" | "auto-follow-background";
    alignment?: "horizontal" | "tangent";
    background?: "none" | "box";
}
export interface EdgeGeometry {
    routingPoints?: Point[];
    routing?: EdgeRouting;
    routeMode?: "auto" | "manual";
    labelPlacement?: EdgeLabelPlacement | null;
    labelAppearance?: EdgeLabelAppearance;
}
/** Null explicitly removes optional presentation, including for exact history replay. */
export type EdgeGeometryPatch = Omit<EdgeGeometry, "routing" | "routeMode" | "labelAppearance"> & {
    routing?: EdgeRouting | null;
    routeMode?: "auto" | "manual" | null;
    labelAppearance?: EdgeLabelAppearance | null;
};
export interface PortLayoutHint {
    /** Omission or auto derives the side from this view's connected geometry. */
    side?: "auto" | "left" | "right" | "top" | "bottom";
    /** Optional position along the selected side, from zero to one. */
    offset?: number;
}
export declare const SLOT_DISPLAYS: readonly ["expanded", "collapsed"];
export type SlotDisplay = (typeof SLOT_DISPLAYS)[number];
export type ViewRepresentation = "presentation" | "structree";
export declare const PRESENTATION_MODES: readonly ["subsystem", "structree", "structree-with-slots"];
export type PresentationMode = (typeof PRESENTATION_MODES)[number];
/** Transient editor presentation. It is never part of a model or saved view. */
export interface DiagramDisplayOptions {
    /** Omission uses each object's subsystem notation. */
    mode?: PresentationMode;
    /** Temporary named-slot visibility by semantic entity ID, shared by its occurrences. */
    slotOverrides?: Readonly<Record<string, SlotDisplay>>;
}
export interface NodeLayoutHint {
    pinned?: boolean;
    band?: string;
    order?: number;
    /** Attach a relation-object occurrence to the label of its exact backing edge appearance. */
    edgeOccurrenceId?: string;
    /** Read-only view or subsystem content presentation; the source identity never changes. */
    viewReferenceDisplay?: "card" | "embed";
    /** Assign this appearance to a container appearance, without asserting source membership. */
    containerOccurrenceId?: string;
    /** Show read-only source-backed member-to-container connectors. */
    showMembership?: boolean;
    /** @deprecated Read compatibility only. Global display options control named slots. */
    slotDisplay?: SlotDisplay;
    /** Estimation/mind-map branch placement belongs to this occurrence, never its shared object. */
    branchSide?: "auto" | "left" | "right";
    /** Port presentation is local to this node occurrence. */
    ports?: Record<string, PortLayoutHint>;
}
export type LayoutEdgeRole = "hierarchy" | "traceability" | "dependency" | "association" | "annotation";
export declare const LAYOUT_DIRECTIONS: readonly ["right", "left", "down", "up"];
export type LayoutDirection = (typeof LAYOUT_DIRECTIONS)[number];
export declare const RELATION_DIRECTIONS: readonly ["forward", "reverse"];
export type RelationDirection = (typeof RELATION_DIRECTIONS)[number];
export declare const CONNECTION_ROUTINGS: readonly ["smooth", "direct", "perpendicular"];
export type ConnectionRouting = (typeof CONNECTION_ROUTINGS)[number];
export declare const EDGE_OVERLAPS: readonly ["all", "by-type", "none"];
export type EdgeOverlap = (typeof EDGE_OVERLAPS)[number];
export interface ConnectionLayoutPreferences {
    /** Minimum gap between node/port envelopes during arrangement, in diagram units. */
    minimumNodeDistance?: number;
    /** Clearance between automatic perpendicular routes and unrelated node/port envelopes. */
    minimumNodeEdgeDistance?: number;
    /** Presentation order only; omission resolves to target before source for the next layout. */
    relationDirection?: RelationDirection;
    /** Policy for automatic connection geometry; existing saved routes are not rewritten on load. */
    connectionRouting?: ConnectionRouting;
    /** Sharing near a common node only; long shared trunks are not allowed by this policy. */
    edgeOverlap?: EdgeOverlap;
    /** Minimum separation between parallel automatic tracks, in diagram units. */
    minimumEdgeDistance?: number;
}
export declare const EDGE_LENGTH_PRIORITIES: readonly ["longest-first", "total-first"];
export type EdgeLengthPriority = (typeof EDGE_LENGTH_PRIORITIES)[number];
export declare const MIN_LAYER_SPAN = 160;
export declare const MAX_LAYER_SPAN = 10000;
export interface LayerLayoutPreferences {
    /** Omission allows a wide semantic layer to wrap into multiple rows or columns. */
    layerWrapping?: boolean;
    /** Cross-layer envelope span in canvas units; omission selects an automatic target. */
    maxLayerSpan?: number;
    /** Omission prioritizes the longest connection before aggregate edge length. */
    edgeLengthPriority?: EdgeLengthPriority;
}
export interface ViewLayoutSettings extends LayerLayoutPreferences, ConnectionLayoutPreferences {
    /** @deprecated Read compatibility only. Global display options control representation. */
    representation?: ViewRepresentation;
    /** @deprecated Read compatibility only. Global display options control named slots. */
    slotDisplay?: SlotDisplay;
    /** Inline native Structree content in this view; omission respects occurrence hints. */
    structreeMarkdown?: "per-node" | "show" | "hide";
    preset?: "schematic" | "typed" | "layered-enhanced";
    /** The last explicitly applied subsystem layout; never a rule for view membership. */
    typedLayout?: {
        id: string;
        version: number;
    };
    arrangement?: "staggered" | "banded";
    direction?: LayoutDirection;
    spacing?: number;
    /** Omission means auto; compact keeps the compact layout strategy. */
    routingSpace?: "auto" | "compact";
    caption?: "label" | "type" | "both" | "hidden";
    labelPosition?: EdgeLabelAppearance["position"];
    labelAlignment?: EdgeLabelAppearance["alignment"];
    labelBackground?: EdgeLabelAppearance["background"];
    edgeRoles?: Record<string, {
        role: LayoutEdgeRole;
        direction?: "forward" | "reverse";
    }>;
}
export interface EdgeOccurrence extends EdgeGeometry {
    id: string;
    relationshipId: string;
    sourceOccurrenceId: string;
    targetOccurrenceId: string;
}
/** All filters in a stage intersect. Missing fields match only notExists. */
export interface ViewFilter {
    field: "id" | "type" | "title" | "text" | "properties" | "metadata" | "tags" | "flex" | "expression";
    /** Exact own-property components, including literal dots in a key. */
    path?: string[];
    operator: "equals" | "notEquals" | "contains" | "notContains" | "matches" | "exists" | "notExists" | "gt" | "gte" | "lt" | "lte";
    value?: import("../subsystems/base/notation.ts").Scalar;
    /** Titles and search text default to insensitive matching; other fields are exact. */
    caseSensitive?: boolean;
}
export interface ViewSource {
    id: string;
    name?: string;
    enabled?: boolean;
    viewTypeId?: string;
    nodeFilters?: ViewFilter[];
    edgeFilters?: ViewFilter[];
    expression?: string;
    recipe?: import("./view-evolution/contracts.js").ViewRecipeProvenance;
}
/** Only occurrences created by saved sources belong here; everything else is manual. */
export interface ViewSourceMembership {
    nodeIds: string[];
    edgeIds: string[];
}
/** Evaluated semantic identities, never executable source text. */
export interface ViewSourceSelection {
    entityIds: readonly string[];
    relationshipIds: readonly string[];
    sourceResults?: import("./view-evolution/contracts.js").ViewSourceResult[];
}
/** Internal preservation context from the same guarded source observation. */
export interface ViewSourceRetention {
    occurrenceIds: string[];
    bounds: Bounds[];
    protectedNodeIds: string[];
    manualNodeIds: string[];
}
export interface ViewSourceObservation {
    snapshot: ModelSnapshot;
    retainedViews?: Record<string, ViewSourceRetention>;
}
export interface ModelTransactionOptions {
    preserveHiddenViewIds?: readonly string[];
}
export interface DiagramView {
    id: string;
    name: string;
    viewTypeId?: string;
    /** Navigation lineage; membership and layout remain independent. */
    parentViewId?: string;
    nodes: Record<string, NodeOccurrence>;
    edges: Record<string, EdgeOccurrence>;
    layout?: ViewLayoutSettings;
    nodeHints?: Record<string, NodeLayoutHint>;
    sources?: ViewSource[];
    sourceMembership?: ViewSourceMembership;
    generation?: import("./view-evolution/contracts.js").ViewGenerationState;
}
export interface AllViewLayout {
    nodes: Record<string, Bounds>;
    edges: Record<string, EdgeGeometry>;
    layout?: ViewLayoutSettings;
    nodeHints?: Record<string, NodeLayoutHint>;
}
export interface ViewSummary {
    id: string;
    name: string;
    viewTypeId: string;
    parentViewId?: string;
    all: boolean;
    nodeCount: number;
    edgeCount: number;
    hiddenNodeCount: number;
    hiddenEdgeCount: number;
}
export interface ViewProjection extends DiagramView {
    viewTypeId: string;
    all: boolean;
    hiddenNodeCount: number;
    hiddenEdgeCount: number;
}
export interface ObjectQuery {
    kind?: "node" | "edge";
    type?: string;
    text?: string;
}
export interface ObjectMatch {
    kind: "node" | "edge";
    objectId: string;
    type: string;
    label: string;
}
export interface ViewMatch extends ObjectMatch {
    occurrenceId: string;
}
export interface ObjectUsage {
    kind: "node" | "edge";
    objectId: string;
    label: string;
    type: string;
    views: {
        viewId: string;
        name: string;
        viewTypeId: string;
        all: boolean;
        occurrenceIds: string[];
        visibleOccurrenceIds: string[];
        related: {
            relationshipId: string;
            direction: "incoming" | "outgoing" | "undirected" | "self";
            otherId: string;
            label: string;
            type: string;
            visible: boolean;
        }[];
    }[];
}
export interface ModelDocument {
    schemaVersion: 1;
    id: string;
    name: string;
    revision: number;
    /** The starter system and namespace of legacy, unqualified type IDs. */
    profile: SystemPin;
    /** Vocabulary versions pinned by a successful write. Absent on legacy files. */
    systems?: SystemPin[];
    /** Named card schemas scoped to this model and shared by all its views. */
    flexCardTypes?: Record<string, FlexCardType>;
    /** Retired canonical IDs resolve to their surviving object; null relationships were explicitly consumed. */
    identityAliases?: import("./object-merge/contracts.js").IdentityAliases;
    entities: Record<string, Entity>;
    relationships: Record<string, Relationship>;
    views: Record<string, DiagramView>;
    /** Geometry only for the always complete, computed @all projection. */
    allLayout?: AllViewLayout;
}
export interface Diagnostic {
    code: string;
    message: string;
    severity: "error" | "warning" | "info";
    elementIds: string[];
}
export type Operation = {
    kind: "createEntity";
    entity: Entity;
} | {
    kind: "updateEntity";
    entityId: string;
    type?: string;
    label?: string;
    properties?: Properties;
    unsetProperties?: string[];
    metadata?: ObjectMetadata | null;
    tags?: ObjectTags | null;
    flex?: FlexCard[] | null;
} | {
    kind: "setEntityPorts";
    entityId: string;
    ports: PortDefinition[];
} | {
    kind: "deleteEntity";
    entityId: string;
    cascade?: boolean;
} | {
    kind: "createRelationship";
    relationship: Relationship;
} | {
    kind: "updateRelationship";
    relationshipId: string;
    type?: string;
    sourceId?: string;
    targetId?: string;
    sourcePortId?: string | null;
    targetPortId?: string | null;
    label?: string | null;
    properties?: Properties;
    unsetProperties?: string[];
    metadata?: ObjectMetadata | null;
    tags?: ObjectTags | null;
    flex?: FlexCard[] | null;
    assertion?: AssertionAnnotation | null;
} | {
    kind: "setFlexCardType";
    typeName: string;
    definition: FlexCardType;
} | {
    kind: "removeFlexCardType";
    typeName: string;
} | {
    kind: "deleteRelationship";
    relationshipId: string;
} | {
    kind: "createView";
    viewId: string;
    name: string;
    viewTypeId?: string;
    parentViewId?: string;
} | {
    kind: "renameView";
    viewId: string;
    name: string;
} | {
    kind: "setViewType";
    viewId: string;
    viewTypeId: string;
} | {
    kind: "setViewSources";
    viewId: string;
    sources: ViewSource[];
} | {
    kind: "refreshViewSources";
    viewId: string;
} | {
    kind: "setViewGeneration";
    viewId: string;
    policy?: import("./view-evolution/contracts.js").ViewUpdatePolicy;
    paused?: boolean;
    placement?: import("./view-evolution/contracts.js").ViewPlacementPolicy;
} | {
    kind: "setViewMembership";
    viewId: string;
    decision: import("./view-evolution/contracts.js").ViewMembershipDecision;
} | {
    kind: "materializeView";
    viewId: string;
}
/** Exact view history/scenario restoration, including generation intent; no query evaluation. */
 | {
    kind: "restoreViewState";
    viewId: string;
    view: DiagramView | null;
} | {
    kind: "restoreAllLayout";
    layout: AllViewLayout | null;
} | {
    kind: "restoreIdentityAliases";
    aliases: import("./object-merge/contracts.js").IdentityAliases | null;
}
/** Exact historical metadata restoration; membership is restored by the same guarded batch. */
 | {
    kind: "restoreViewSources";
    viewId: string;
    sources?: ViewSource[];
    sourceMembership?: ViewSourceMembership;
    generation?: import("./view-evolution/contracts.js").ViewGenerationState;
    occurrences?: Pick<DiagramView, "nodes" | "edges" | "nodeHints">;
} | {
    kind: "deleteView";
    viewId: string;
} | {
    kind: "cloneView";
    sourceViewId: string;
    viewId: string;
    name: string;
    selection?: string[];
    viewTypeId?: string;
    parentViewId?: string;
} | {
    kind: "includeObjects";
    viewId: string;
    entityIds?: string[];
    relationshipIds?: string[];
    includeRelations?: boolean;
    position?: Point;
} | {
    kind: "addNodeOccurrence";
    viewId: string;
    occurrence: NodeOccurrence;
    includeRelations?: boolean;
} | {
    kind: "updateNodeOccurrence";
    viewId: string;
    occurrenceId: string;
    bounds: Bounds;
} | {
    kind: "addEdgeOccurrence";
    viewId: string;
    occurrence: EdgeOccurrence;
} | ({
    kind: "updateEdgeOccurrence";
    viewId: string;
    occurrenceId: string;
} & EdgeGeometryPatch) | {
    kind: "updateViewLayout";
    viewId: string;
    nodes?: Record<string, Bounds>;
    edges?: Record<string, EdgeGeometryPatch>;
    settings?: ViewLayoutSettings | null;
    nodeHints?: Record<string, NodeLayoutHint | null>;
} | {
    kind: "removeOccurrence";
    viewId: string;
    occurrenceId: string;
};
export interface ChangeSet {
    expectedRevision: number;
    expectedChecksum: string;
    operations: Operation[];
}
export interface ModelSnapshot {
    document: ModelDocument;
    checksum: string;
    /** Identifies the durable cache incarnation; complete cache replacement starts a new epoch. */
    projectionEpoch?: string;
    /** Monotonic publication order within the cache epoch, including filesystem repairs. */
    projectionGeneration?: number;
    /** A durable source receipt stays successful even when a rebuildable cache needs repair. */
    persistence?: {
        source: "committed";
        index: "fresh" | "pending";
        error?: string;
    };
}
export interface SafeCopyRequest {
    id: string;
    name: string;
    expectedRevision: number;
    expectedChecksum: string;
}
export interface SafeConversionReport {
    sourceId: string;
    sourceRevision: number;
    entityCount: number;
    relationshipCount: number;
    viewCount: number;
    nodeOccurrenceCount: number;
    edgeOccurrenceCount: number;
    remappedEntityCount: number;
    remappedRelationshipCount: number;
    remappedViewCount: number;
    remappedPortCount: number;
    operatingModelCount: number;
    revealedNodeOccurrenceCount: number;
    revealedEdgeOccurrenceCount: number;
    hiddenNodeOccurrenceCount: number;
    hiddenEdgeOccurrenceCount: number;
}
export interface SafeCopyResult {
    snapshot: ModelSnapshot;
    report: SafeConversionReport;
}
export interface ModelSummary {
    id: string;
    name: string;
    profile: SystemPin;
    systems?: SystemPin[];
    revision: number;
    entityCount: number;
    relationshipCount: number;
    storagePath?: string;
    storageKind?: "dot-local";
}
export interface PreviewResult {
    valid: boolean;
    diagnostics: Diagnostic[];
    snapshot?: ModelSnapshot;
    baseRevision: number;
}
export interface PreparedChangeSummary {
    operationCount: number;
    operationKinds: {
        kind: string;
        count: number;
    }[];
    totalChanges: number;
    changes: {
        kind: "entity" | "relationship" | "view" | "flexCardType";
        action: "create" | "update" | "delete";
        id: string;
        label?: string;
        fields?: string[];
    }[];
    omittedChanges: number;
}
/** An immutable intent reference; possession never grants authority to write. */
export interface PreparedChange {
    id: string;
    workspaceId: string;
    modelId: string;
    expectedRevision: number;
    expectedChecksum: string;
    proposedRevision: number;
    proposedChecksum: string;
    operationsDigest: string;
    validationDigest: string;
    createdAt: string;
    expiresAt: string;
    summary: PreparedChangeSummary;
}
export interface PreparedChangePreview {
    valid: boolean;
    diagnostics: Diagnostic[];
    omittedDiagnostics: number;
    changeSet?: PreparedChange;
}
export interface PreparedChangeReceipt {
    requestId: string;
    payloadHash: string;
    changeSetId: string;
    workspaceId: string;
    modelId: string;
    operationsDigest: string;
    validationDigest: string;
    baseRevision: number;
    baseChecksum: string;
    revision: number;
    checksum: string;
    recordedAt: string;
    source: "committed";
    /** Views written by this batch and present at its commit; later edits may remove them. */
    viewIds?: string[];
    omittedViewIds?: number;
}
export interface PreparedChangeResult {
    receipt: PreparedChangeReceipt;
    replayed: boolean;
    /** This observation is separate from the immutable source receipt. */
    projection: {
        status: "fresh" | "pending" | "unknown";
        revision?: number;
        checksum?: string;
        code?: string;
    };
}
export interface PreparedChangeReadOptions {
    includeOperations?: boolean;
    offset?: number;
    limit?: number;
    maxBytes?: number;
}
export interface PreparedChangeDetails {
    changeSet: PreparedChange;
    operations?: Operation[];
    page?: {
        offset: number;
        total: number;
        nextOffset: number | null;
        oversizedOperation?: {
            index: number;
            bytes: number;
        };
    };
}
export interface PreparedChangeOptions extends ModelTransactionOptions {
    maxBytes?: number;
    ttlMs?: number;
    queryContext?: {
        now: number;
    };
}
export interface PreparedChangeInput {
    change: ChangeSet;
    queryContext?: {
        now: number;
    };
}
export declare function invalidPreview(error: unknown, baseRevision: number): PreviewResult;
export interface RelationshipPorts {
    sourcePortId?: string;
    targetPortId?: string;
}
export interface RelationshipOption {
    typeId: string;
    direction: "forward" | "reverse";
    requiredProperties: Record<string, PropertySpec>;
}
export declare class DomainError extends Error {
    code: string;
    details: Diagnostic[];
    status: number;
    constructor(code: string, message: string, details?: Diagnostic[], status?: number);
    toString(): string;
}
/** Model files are durable; a later observation or runtime failure prevented a snapshot. */
export declare class ModelCreatedProjectionError extends DomainError {
    readonly modelId: string;
    readonly projectionCode: string;
    constructor(modelId: string, projectionCode: string);
}
export type ModelSourceScope = "isolated" | "project";
export interface ModelRepository {
    /** Stable, local application artifact root, separate from canonical objects and rebuildable indexes. */
    evolutionArtifactDirectory?(): Promise<string>;
    /** Check workflow write policy without creating artifacts, caches or source leases. */
    assertEvolutionArtifactWrite?(id: string): Promise<void>;
    /** Foreground mutation activity can postpone/cancel disposable derivation. */
    noteActivity?(id: string): void;
    /** Bounded editor leases postpone disposable derivation while a user is active. */
    noteEditorActivity?(id: string, clientId: string, active: boolean): void;
    list(): Promise<ModelSummary[]>;
    /** Mount paths for every admitted storage, including mounts whose projection currently fails. */
    listStoragePaths?(): Promise<readonly {
        readonly id: string;
        readonly path: string;
        readonly sourceRoot?: string;
    }[]>;
    getIssues?(): Diagnostic[];
    /** Source-backed repositories can pass the observation they have already projected. */
    watchChanges?(callback: (id: string, snapshot?: ModelSnapshot) => void): Promise<() => void>;
    close?(): Promise<void>;
    get(id: string): Promise<ModelSnapshot>;
    /** Internal raw-view preservation context; never included in public snapshots. */
    getViewSourceSnapshot?(id: string): Promise<ViewSourceObservation>;
    resolveProfiles?(): Profile[];
    /** Raw packs for an existing model's mounted source registry. */
    resolveModelProfiles?(modelId: string): Profile[];
    resolveModelProfile?(document: ModelDocument): Profile;
    create(document: ModelDocument, sourceScope?: ModelSourceScope): Promise<ModelSnapshot>;
    /** Source-backed models prepare from the full retained file set without committing or publishing. */
    previewTransaction?(id: string, expectedRevision: number, expectedChecksum: string, transform: (document: ModelDocument) => ModelDocument, options?: ModelTransactionOptions): Promise<PreviewResult>;
    transact(id: string, expectedRevision: number, expectedChecksum: string, transform: (document: ModelDocument) => ModelDocument, options?: ModelTransactionOptions): Promise<ModelSnapshot>;
    prepareChanges?(id: string, change: ChangeSet, transform: (document: ModelDocument) => ModelDocument, options?: PreparedChangeOptions): Promise<PreparedChangePreview>;
    applyPreparedChanges?(id: string, request: {
        changeSetId: string;
        requestId: string;
    }, transform: (document: ModelDocument, operations: Operation[]) => ModelDocument): Promise<PreparedChangeResult & {
        snapshot?: ModelSnapshot;
    }>;
    getPreparedChange?(id: string, changeSetId: string, options?: PreparedChangeReadOptions): Promise<PreparedChangeDetails>;
    /** Read immutable intent for asynchronous evaluation before acquiring its commit lease. */
    getPreparedChangeInput?(id: string, changeSetId: string): Promise<PreparedChangeInput>;
    getChangeReceipt?(id: string, requestId: string): Promise<PreparedChangeReceipt | null>;
}
export interface PlatformService {
    profiles(): Profile[];
    getProfile(id: string, version?: string): Profile;
    getModelProfile(document: ModelDocument): Profile;
    listModels(): Promise<ModelSummary[]>;
    storageIssues?(): Diagnostic[];
    getModel(id: string): Promise<ModelSnapshot>;
    createModel(input: {
        id: string;
        name: string;
        profileId?: string;
        profileVersion?: string;
        sourceScope?: ModelSourceScope;
    }): Promise<ModelSnapshot>;
    copyWithUnifiedSafe(sourceId: string, input: SafeCopyRequest): Promise<SafeCopyResult>;
    preview(id: string, change: ChangeSet): Promise<PreviewResult>;
    apply(id: string, change: ChangeSet): Promise<ModelSnapshot>;
    /** Flush deferred geometry without publishing an uncommitted model version. */
    flushGeometry?(id?: string): Promise<void>;
    /** Serialize a native source mutation after pending geometry and track shutdown. */
    withMandatoryWrite?<T>(id: string, work: () => Promise<T>): Promise<T>;
    validate(id: string): Promise<Diagnostic[]>;
    checkRelationship(id: string, edgeType: string, sourceId: string, targetId: string, ports?: RelationshipPorts): Promise<{
        allowed: boolean;
        reason?: string;
    }>;
    relationshipOptions(id: string, sourceId: string, targetId: string, ports?: RelationshipPorts): Promise<RelationshipOption[]>;
    allowedTargets(id: string, edgeType: string, sourceId: string, sourcePortId?: string): Promise<{
        targetId: string;
        allowed: boolean;
        reason?: string;
    }[]>;
    subscribe(listener: (modelId: string, snapshot: ModelSnapshot) => void): () => void;
}

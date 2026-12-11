import type { Entity, ModelSnapshot, Profile, Relationship, ViewProjection } from "../contracts.js";
export declare const MERMAID_TARGETS: readonly ["flowchart", "sequence", "class", "er", "gantt", "mindmap", "kanban", "use-case", "swimlane"];
export type MermaidTarget = (typeof MERMAID_TARGETS)[number];
export type ExportSource = {
    kind: "model";
} | {
    kind: "view";
    viewId: string;
} | {
    kind: "visible-view";
    viewId: string;
    nodeIds: string[];
    edgeIds: string[];
    filter?: unknown;
} | {
    kind: "selection";
    nodeIds?: string[];
    edgeIds?: string[];
    viewId?: string;
    occurrenceIds?: string[];
} | {
    kind: "object";
    objectId: string;
} | {
    kind: "relationship";
    relationshipId: string;
} | {
    kind: "query-result";
    nodeIds?: string[];
    edgeIds?: string[];
    values?: unknown[];
    query?: string;
    parameters?: Record<string, unknown>;
    complete?: boolean;
    observationChecksum?: string;
} | {
    kind: "native-family";
    systemId: string;
} | {
    kind: "estimation";
    rootId?: string;
} | {
    kind: "planning";
    scopeId?: string;
};
export interface MermaidTargetProfile {
    id: string;
    mermaidVersion: string | null;
    buildVariant: string;
    supportedTargets: readonly MermaidTarget[];
    beta: boolean;
    verification: "pinned-runtime" | "conservative-subset" | "unverified-external";
}
export interface MermaidExportRequest {
    source: ExportSource;
    representation?: MermaidTarget | "auto";
    targetProfileId?: "local-12.4.1" | "portable";
    snapshot?: "confirmed" | "working";
    references?: "cards" | "graph-preview-once" | "document-sections";
    fidelity?: "annotated-projection" | "require-supported-semantics";
    package?: "mmd" | "markdown" | "bundle";
    direction?: "TB" | "LR" | "BT" | "RL";
    occurrences?: "canonical" | "preserve";
    laneBy?: "pool" | "lane" | "status" | "team";
    lanes?: {
        id: string;
        label: string;
        nodeIds: string[];
    }[];
    includeProperties?: boolean;
    includeEvidence?: boolean;
    includeSourceData?: boolean;
    includeOwnedMembers?: boolean;
    limits?: {
        nodes?: number;
        edges?: number;
        bytes?: number;
        diagrams?: number;
        referenceDepth?: number;
    };
}
export interface ExportDiagnostic {
    code: string;
    severity: "info" | "warning" | "error";
    message: string;
    elementIds: string[];
    action?: string;
    axis?: "semantic-facts" | "structure" | "presentation" | "interaction";
}
export interface ExportNode {
    id: string;
    modelId: string;
    symbol: string;
    type: string;
    system: string;
    kind: string;
    label: string;
    properties: Entity["properties"];
    boundary: boolean;
    occurrenceId?: string;
    source?: Entity;
    derived?: "query-value";
}
export interface ExportEdge {
    id: string;
    modelId: string;
    symbol: string;
    type: string;
    system: string;
    kind: string;
    label: string;
    source: string;
    target: string;
    properties: Relationship["properties"];
    sourceRecord: Relationship;
}
export interface ExportGroup {
    id: string;
    label: string;
    members: string[];
    sourceId?: string;
}
export interface GraphIR {
    kind: "graph";
    nodes: ExportNode[];
    edges: ExportEdge[];
    groups: ExportGroup[];
}
export interface HierarchyIR {
    kind: "hierarchy";
    nodes: ExportNode[];
    edges: ExportEdge[];
    roots: string[];
    children: Record<string, string[]>;
}
export interface RecordMember {
    id: string;
    name: string;
    type: string;
    signature?: string;
    key?: "PK" | "UK" | "FK";
}
export interface RecordsIR {
    kind: "records";
    records: {
        node: ExportNode;
        members: RecordMember[];
    }[];
    edges: ExportEdge[];
}
export interface InteractionStep {
    kind: "message" | "open" | "branch" | "close" | "note";
    text: string;
    source?: string;
    target?: string;
    messageKind?: string;
    id: string;
    operator?: string;
}
export interface InteractionIR {
    kind: "interaction";
    participants: ExportNode[];
    steps: InteractionStep[];
}
export interface ScheduleIR {
    kind: "schedule";
    rows: {
        id: string;
        symbol: string;
        label: string;
        section: string;
        start: string;
        finish: string;
        milestone: boolean;
    }[];
}
export interface BoardIR {
    kind: "board";
    columns: ExportGroup[];
    nodes: ExportNode[];
}
export type MermaidIR = GraphIR | HierarchyIR | RecordsIR | InteractionIR | ScheduleIR | BoardIR;
export interface ExportArtifact {
    filename: string;
    mediaType: string;
    content: string;
    target?: MermaidTarget;
}
export interface ExportVerification {
    structural: "passed" | "failed";
    syntax: "not-run" | "passed" | "failed";
    render: "not-run" | "passed" | "failed";
    runtime: string | null;
    fullDomainConformance: false;
}
export interface ExportManifest {
    schema: "dot-local.mermaid-export.v1";
    exporterVersion: string;
    targetProfile: MermaidTargetProfile;
    requestedRepresentation: MermaidTarget | "auto";
    sourceRefs: {
        modelId: string;
        kind: "node" | "edge";
        id: string;
        type: string;
        boundary?: boolean;
    }[];
    sourceRevisions: {
        modelId: string;
        revision: number;
        checksum: string;
        snapshot: "confirmed" | "working";
    }[];
    observationConsistency: "single-model-snapshot" | "nontransactional-multi-model";
    scope: ExportSource;
    queryAndFilterParameters: unknown;
    symbolMap: {
        symbol: string;
        modelId: string;
        sourceId: string;
        kind: "node" | "edge" | "value";
        occurrenceId?: string;
    }[];
    occurrenceAliases: {
        symbol: string;
        sourceId: string;
        occurrenceId: string;
    }[];
    files: {
        filename: string;
        mediaType: string;
        target?: MermaidTarget;
        bytes: number;
    }[];
    diagnostics: ExportDiagnostic[];
    completeness: "complete" | "partial" | "blocked";
    verification: ExportVerification;
    fidelity: Record<"semantic-facts" | "structure" | "presentation" | "interaction", "preserved" | "annotated" | "projected" | "not-exported">;
    sync?: unknown;
    counts: {
        nodes: number;
        relationships: number;
        boundaryNodes: number;
        appearances: number;
    };
    /** A failed export can return a bounded protocol summary instead of oversized inventories. */
    failureSummary?: {
        reason: "output-budget";
        budgetBytes: number;
        inventoriesOmitted: true;
        scopeParametersOmitted: true;
        diagnosticsTotal: number;
    };
}
export interface MermaidExportResult {
    artifacts: ExportArtifact[];
    manifest: ExportManifest;
    diagnostics: ExportDiagnostic[];
    completeness: ExportManifest["completeness"];
    verification: ExportVerification;
}
export interface ExportContext {
    /** Logical display membership, never a DOM/viewport-virtualization sample. */
    projection?: ViewProjection;
    sync?: unknown;
    /** Resolved by the host; compiler never reads files, performs fetches, or writes sources. */
    referencedModels?: ReadonlyMap<string, {
        snapshot: ModelSnapshot;
        profile: Profile;
    }>;
    partial?: boolean;
}
export declare const MERMAID_PROFILES: readonly MermaidTargetProfile[];

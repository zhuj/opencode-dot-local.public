import type { NotationEdge, NotationNode, Properties, Scalar, SystemPin } from "../base/notation.ts";
/** Small, source-only contract shared by the five modeling vocabularies. No editor dependencies. */
export interface ModelingNode {
    id: string;
    type: string;
    label?: string;
    properties: Readonly<Properties>;
}
export interface ModelingEdge extends ModelingNode {
    sourceId: string;
    targetId: string;
}
export interface ModelingDocument {
    entities: Readonly<Record<string, ModelingNode>>;
    relationships: Readonly<Record<string, ModelingEdge>>;
}
export interface ModelingTypeIdentity {
    id: string;
    systemId?: string;
    localTypeId?: string;
    sourceKind?: string;
}
export interface ModelingProfile extends SystemPin {
    systems?: readonly SystemPin[];
    nodeTypes: readonly (ModelingTypeIdentity & Pick<NotationNode, "properties">)[];
    edgeTypes: readonly (ModelingTypeIdentity & Partial<NotationEdge>)[];
}
export interface ModelingDiagnostic {
    code: string;
    message: string;
    severity: "error" | "warning" | "info";
    elementIds: string[];
}
export type ModelingSystem = "use-case" | "data-type" | "class" | "sequence" | "er";
export declare const MODELING_SYSTEMS: readonly ModelingSystem[];
export declare const MODELING_VERSION = "0.1.0";
export declare const DATA_DEFINITIONS: readonly ["scalar", "record", "enum", "alias", "collection", "union"];
export declare const DATA_DEFINITION_IDS: readonly string[];
export declare function typeIdentity(profile: ModelingProfile, type: ModelingTypeIdentity): string;
export declare const compareId: (a: string, b: string) => number;
export declare function createModelingContext(document: ModelingDocument, profile: ModelingProfile): {
    document: ModelingDocument;
    profile: ModelingProfile;
    diagnostics: ModelingDiagnostic[];
    nodes: ModelingNode[];
    edges: ModelingEdge[];
    canonical: (item: ModelingNode) => string;
    active: (system: ModelingSystem) => boolean;
    is: (item: ModelingNode | undefined, id: string) => boolean;
    of: (system: ModelingSystem, kind?: string) => ModelingNode[];
    rels: (system: ModelingSystem, kind?: string) => ModelingEdge[];
    outgoing: (id: string, kind?: string) => ModelingEdge[];
    incoming: (id: string, kind?: string) => ModelingEdge[];
    target: (id: string, kind: string) => ModelingNode | undefined;
    parent: (id: string, kinds: readonly string[]) => ModelingNode | undefined;
    children: (id: string, kind: string) => ModelingNode[];
    property: (item: ModelingNode, key: string) => Scalar | undefined;
    text: (item: ModelingNode, key: string, fallback?: string) => string;
    number: (item: ModelingNode, key: string, fallback?: number) => number;
    report: (code: string, message: string, ids: readonly string[], severity?: ModelingDiagnostic["severity"]) => void;
    reference: (item: ModelingNode, key: string, allowed: readonly string[], required?: boolean) => ModelingNode | undefined;
    single: (id: string, edgeKind: string, required?: boolean) => ModelingNode | undefined;
    owned: (item: ModelingNode, kinds: readonly string[]) => ModelingNode | undefined;
    uniqueMembers: (owner: ModelingNode, edgeKind: string, names?: boolean) => ModelingNode[];
    ref: (item: ModelingNode, edge?: boolean) => string;
};
export type ModelingContext = ReturnType<typeof createModelingContext>;
/** Detects cycles without recursion; large or malformed models remain bounded. */
export declare function topologicalRanks(ids: readonly string[], links: readonly {
    sourceId: string;
    targetId: string;
}[]): {
    ranks: Map<string, number>;
    order: string[];
    cyclic: string[];
};
export declare function validateMultiplicity(ctx: ModelingContext, node: ModelingNode, lowerKey?: string, upperKey?: string): void;

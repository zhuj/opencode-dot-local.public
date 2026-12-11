import type { PropertySpec } from "../base/notation.ts";
import type { SemanticAssertion } from "./contracts.ts";
/** Read contracts. Source objects and guarded domain writers remain authoritative. */
export interface SemanticOrigin {
    owner: string;
    sourceKind: "native" | "modeled" | "projection";
    sourceRef?: string;
    path?: string;
    fieldPath?: string;
    checksum?: string;
    modelId?: string;
}
export interface SemanticStatement extends SemanticAssertion {
    origin: SemanticOrigin;
}
export interface SemanticObject {
    reference: string;
    kind: "object" | "node" | "edge" | "view";
    type: string;
    id: string;
    label: string;
    origin: SemanticOrigin;
}
export interface SemanticIssue {
    code: string;
    message: string;
    reference?: string;
    statementId?: string;
    severity: "warning" | "error";
}
export interface SemanticCoverage {
    scope: "native" | "model" | "catalog";
    complete: boolean;
    truncated: boolean;
    inspected: number;
    returned: number;
    issues: SemanticIssue[];
    observedAt: string;
    modelId?: string;
    nextOffset?: number;
    /** Projection limits do not page the owning source reader's snapshot I/O. */
    sourceRead?: "snapshot" | "direct" | "catalog";
    maxScan?: number;
    maxBytes?: number;
    observationRevision?: string;
    schemaDigest?: string;
    consistency?: "non-transactional";
    workspaceNamespace?: string;
}
export interface SemanticEnvelope<T> {
    schemaVersion: 1;
    data: T;
    coverage: SemanticCoverage;
}
export interface SemanticType {
    id: string;
    label: string;
    owner: string;
    kind: "object" | "node" | "edge";
    sourceKind: "native" | "modeled" | "projection";
    description?: string;
    schemaDigest?: string;
}
export interface SemanticPredicate {
    id: string;
    label: string;
    owner: string;
    domain: string[];
    range: string[];
    kind: "relationship" | "field" | "authored";
    sourcePath?: string;
    cardinality?: "one" | "many";
    relationshipKind?: string;
    symmetric?: boolean;
    transitive?: boolean;
    description?: string;
    property?: PropertySpec;
}
/** Composition of existing schemas and vocabulary descriptors, not another schema engine. */
export interface SubsystemManifest {
    id: string;
    versions: string[];
    dependencies: {
        id: string;
        version: string;
    }[];
    typeIds: string[];
    predicateIds: string[];
    viewTypeIds: string[];
    sourceKinds: SemanticType["sourceKind"][];
}
export interface SemanticCatalog {
    types: SemanticType[];
    predicates: SemanticPredicate[];
    subsystems: SubsystemManifest[];
}
export interface SemanticProjection {
    objects: SemanticObject[];
    statements: SemanticStatement[];
    issues: SemanticIssue[];
    inspected: number;
    truncated: boolean;
}
export interface SemanticPage {
    modelId?: string;
    maxScan?: number;
    offset?: number;
    limit?: number;
    maxBytes?: number;
}
export interface SemanticQuery extends SemanticPage {
    subject?: string;
    predicate?: string;
    object?: string;
    includeLiterals?: boolean;
    includeDerived?: boolean;
    reviewState?: "current" | "all" | "proposed" | "accepted" | "disputed" | "superseded" | "retracted" | "unreviewed";
}

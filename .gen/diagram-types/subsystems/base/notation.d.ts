/** Authored graph semantics shared by model vocabularies, independent of presentation. */
export type Scalar = string | number | boolean | null;
export type Properties = Record<string, Scalar>;
export interface DocumentationLink {
    label: string;
    url: string;
}
export interface PropertySpec {
    type: "string" | "number" | "boolean" | "enum";
    label: string;
    description?: string;
    documentation?: DocumentationLink[];
    required?: boolean;
    options?: string[];
    default?: Scalar;
    minimum?: number;
    maximum?: number;
    integer?: boolean;
    minLength?: number;
    maxLength?: number;
    format?: "date" | "date-time" | "uri" | "object-reference";
    /** Authored measurement unit; no implicit unit conversion is performed. */
    unit?: string;
}
export interface PortSemantics {
    id: string;
    label: string;
    direction: "in" | "out" | "both";
    property?: string;
    edgeTypes?: string[];
}
export interface NotationNode {
    id: string;
    label: string;
    description?: string;
    documentation?: DocumentationLink[];
    junction?: "and" | "or";
    special?: "annotation";
    properties?: Record<string, PropertySpec>;
    ports?: PortSemantics[];
}
export type UniversalRelationshipKind = "relates" | "depends-on" | "custom" | "annotates" | "is-the-same";
export interface NotationEdge {
    id: string;
    label: string;
    description?: string;
    documentation?: DocumentationLink[];
    sources: string[];
    targets: string[];
    connections?: {
        source: string;
        target: string;
    }[];
    allowSelf?: boolean;
    allowParallel?: boolean;
    maxIncoming?: number;
    maxOutgoing?: number;
    /** A target can have at most one owning source after following junctions. */
    singleOwner?: boolean;
    universalKind?: UniversalRelationshipKind;
    properties?: Record<string, PropertySpec>;
}
export interface SystemPin {
    id: string;
    version: string;
}
export interface NotationVocabulary extends SystemPin {
    label: string;
    description: string;
    /** Exact vocabulary dependencies for cross-subsystem type references. */
    dependencies?: SystemPin[];
    /** Explicit reuse of canonical native or declared dependency node types. */
    nodeReferences?: string[];
    nodeTypes: NotationNode[];
    edgeTypes: NotationEdge[];
    constraints: {
        kind: "acyclic" | "forest";
        edgeTypes: string[];
    }[];
}

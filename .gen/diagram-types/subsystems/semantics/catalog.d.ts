import type { NotationEdge, NotationNode, NotationVocabulary, PropertySpec, SystemPin } from "../base/notation.ts";
import { type SourceTypeIdentity } from "../domain-objects/storage.ts";
import type { AssertionValue } from "./contracts.ts";
import type { SemanticCatalog } from "./read-contracts.ts";
/** Structural vocabulary input; presentation adapters may add paint and layout fields. */
export interface SemanticTypeOrigin extends Pick<SourceTypeIdentity, "id" | "systemId" | "localTypeId"> {
    sourceKind?: "dot-local";
}
export type SemanticNodeType = Omit<NotationNode, "special"> & SemanticTypeOrigin & {
    special?: "annotation" | "view";
};
export type SemanticEdgeType = NotationEdge & SemanticTypeOrigin;
export interface SemanticVocabulary extends Omit<NotationVocabulary, "nodeTypes" | "edgeTypes"> {
    nodeTypes: SemanticNodeType[];
    edgeTypes: SemanticEdgeType[];
    systems?: SystemPin[];
    viewTypes?: SemanticTypeOrigin[];
}
export interface NativeSemanticDefinition {
    name: string;
    group: string;
    description: string;
    schemaDigest?: string;
    properties?: Readonly<Record<string, PropertySpec>>;
    relations: readonly {
        path: string;
        targetType: string;
        cardinality: "one" | "many";
        kind: string;
        edgeId?: string;
        sourcePath?: string;
    }[];
}
export declare const nativePredicateId: (type: string, field: string) => string;
export declare const fieldPredicateId: (type: string, field: string) => string;
export declare const authoredPredicateId: (verb: string) => string;
export declare const semanticStatementId: (subject: string, predicate: string, object: AssertionValue) => string;
/** A scalar source field keeps its identity when its value is edited. */
export declare const semanticFieldId: (subject: string, predicate: string) => string;
export declare const isNativeSemanticType: (type: SemanticNodeType | undefined) => boolean;
export declare function buildSemanticCatalog(definitions?: readonly NativeSemanticDefinition[], profiles?: readonly SemanticVocabulary[], declarations?: readonly SemanticVocabulary[]): SemanticCatalog;
export declare function semanticPropertyValue(value: string | number | boolean, spec?: PropertySpec): AssertionValue;

import type { PropertySpec } from "../base/notation.ts";
import type { SemanticAssertion } from "./contracts.ts";
export interface SemanticExportOptions {
    /** Required export identity; local dot-local URIs remain scoped to their workspace. */
    namespace: string;
    objects?: readonly {
        reference: string;
        type: string;
        label?: string;
    }[];
}
export declare const SEMANTIC_NAMESPACE_PATTERN: RegExp;
export declare function isSemanticNamespace(namespace: string): boolean;
/** RDF 1.1 statement reification preserves claims without asserting qualified/proposed triples. */
export declare function exportSemanticJsonLd(statements: readonly (SemanticAssertion & {
    origin?: {
        owner?: string;
        sourceRef?: string;
        path?: string;
        checksum?: string;
        fieldPath?: string;
        modelId?: string;
    };
})[], options: SemanticExportOptions): Record<string, unknown>;
export interface ShapeCatalog {
    types: readonly {
        id: string;
        kind: string;
    }[];
    predicates: readonly {
        id: string;
        kind: string;
        domain: readonly string[];
        range: readonly string[];
        sourcePath?: string;
        cardinality?: "one" | "many";
        property?: PropertySpec;
    }[];
}
/** A portable subset for normalized entity graphs, plus a shape for exported assertion records. */
export declare function exportSemanticShapes(catalog: ShapeCatalog, options: Pick<SemanticExportOptions, "namespace">): Record<string, unknown>;

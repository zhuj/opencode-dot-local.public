import { type KnowledgeGraph } from "../../knowledge-graph-schema.ts";
import { type ObjectRef, type SemanticReference } from "../../lib/model/index.ts";
import type { ObjectDefinition, ObjectFacade } from "../../lib/types.ts";
export declare const NATIVE_NAME_PREFIX = "dot-local:";
export interface GraphEntity {
    readonly name: string;
    readonly entityType: string;
    readonly observations: readonly string[];
    readonly observationCount?: number;
}
export interface GraphEdge {
    readonly from: string;
    readonly to: string;
    readonly relationType: string;
}
export interface GraphRecord extends ObjectRef {
    readonly wireName: string;
    readonly alias: string | undefined;
    readonly entityType: string;
    readonly graph: KnowledgeGraph;
    readonly annotatable: boolean;
    readonly retired: boolean;
    readonly owned: KnowledgeGraph["entity"] | undefined;
    readonly references: readonly SemanticReference[];
    readonly checksum: string;
    readonly path: string;
}
interface GraphIssue {
    readonly code: string;
    readonly name?: string;
    readonly source?: ObjectRef;
    readonly path?: string;
}
export interface ExternalGraphTarget {
    readonly type: string;
    readonly id: string;
    readonly label: string;
    readonly checksum: string;
    readonly path: string;
}
/** Host-supplied canonical reader; only read projections may use it. */
export type ExternalGraphResolver = (references: readonly ObjectRef[], signal?: AbortSignal) => Promise<{
    targets: readonly ExternalGraphTarget[];
    issues: readonly GraphIssue[];
}>;
export declare function registerExternalGraphResolver(facade: ObjectFacade, resolver: ExternalGraphResolver): void;
interface OutputCoverage {
    readonly truncated: boolean;
    readonly entities: number;
    readonly relations: number;
    readonly omittedObservations?: number;
    readonly inspectedRelations?: number;
}
export interface GraphCoverage {
    readonly complete: boolean;
    readonly sourceComplete: boolean;
    readonly observedAt: string;
    readonly scan: {
        readonly inspected: number;
        readonly observed: number;
        readonly maximum: number;
    };
    readonly output: OutputCoverage;
    readonly issues: readonly GraphIssue[];
    readonly omittedIssues: number;
    readonly page?: {
        readonly offset: number;
        readonly limit: number;
        readonly observedMatches: number;
        readonly hasMore: boolean;
    };
}
export interface GraphResult<Data> {
    readonly data: Data;
    readonly coverage: GraphCoverage;
}
export declare const graphOwnedId: (name: string) => string;
export declare const qualifiedName: ({ type, id }: ObjectRef) => string;
export declare const visible: (record: GraphRecord) => boolean;
export declare const compareText: (left: string, right: string) => -1 | 0 | 1;
export declare function hasGraphAnnotations(definition: ObjectDefinition): boolean;
export declare function parseQualifiedName(name: string): ObjectRef;
export declare function loadGraphInventory(facade: ObjectFacade, maxScan?: number, signal?: AbortSignal, includeExternalTargets?: boolean): Promise<{
    records: GraphRecord[];
    byRef: Map<string, GraphRecord>;
    sourceComplete: boolean;
    managedMemory: boolean;
    resolve: (name: string) => GraphRecord | undefined;
    report: (issue: GraphIssue) => void;
    coverage(output: OutputCoverage, page?: GraphCoverage["page"]): GraphCoverage;
}>;
export type GraphInventory = Awaited<ReturnType<typeof loadGraphInventory>>;
export {};

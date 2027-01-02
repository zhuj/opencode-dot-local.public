import type { ModelService } from "#diagram/service.js";
import type { ObjectFacade } from "../lib/types.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import { type NativeSemanticDefinition } from "./semantic-catalog.ts";
import type { SemanticEnvelope, SemanticIssue, SemanticObject, SemanticPage, SemanticPredicate, SemanticQuery, SemanticStatement } from "./semantic-contracts.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";
export declare const SEMANTIC_LIMITS: {
    readonly page: 50;
    readonly maxPage: 200;
    readonly scan: 10000;
    readonly maxScan: 50000;
    readonly issues: 100;
    readonly maxBytes: number;
    readonly maximumBytes: number;
    readonly externalReads: 200;
};
export interface SemanticServiceOptions {
    diagram?: () => Promise<ModelService>;
    objects?: StructreeObjectService;
    memory?: FileBackend;
    progress?: FileBackend;
}
export interface SemanticExportRequest extends SemanticQuery {
    format: "jsonld" | "shacl";
    namespace: string;
}
/** Application semantic reads compose existing source owners; no store or mutation API. */
export declare class SemanticService {
    readonly facade: ObjectFacade;
    readonly options: SemanticServiceOptions;
    readonly definitions: NativeSemanticDefinition[];
    private readonly nativeCatalog;
    constructor(facade: ObjectFacade, options?: SemanticServiceOptions);
    private coverage;
    /** Bounds the complete structured envelope. MCP's duplicate text representation is separate. */
    private finish;
    private addAssertions;
    private observe;
    catalog(input?: SemanticPage & {
        kind?: "all" | "types" | "predicates" | "subsystems";
        query?: string;
    }, signal?: AbortSignal): Promise<SemanticEnvelope<{
        entries: ({
            id: string;
            versions: string[];
            dependencies: {
                id: string;
                version: string;
            }[];
            typeIds: string[];
            predicateIds: string[];
            viewTypeIds: string[];
            sourceKinds: import("./semantic-contracts.ts").SemanticType["sourceKind"][];
            entryKind: "subsystem";
        } | {
            id: string;
            label: string;
            owner: string;
            kind: "object" | "node" | "edge";
            sourceKind: "native" | "modeled" | "projection";
            description?: string;
            schemaDigest?: string;
            entryKind: "type";
        } | {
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
            property?: import("../diagrams/contracts.ts").PropertySpec;
            entryKind: "predicate";
        })[];
        total: number;
        offset: number;
        limit: number;
    }>>;
    resolve(input: {
        reference: string;
        modelId?: string;
        maxBytes?: number;
    }, signal?: AbortSignal): Promise<SemanticEnvelope<{
        object: SemanticObject | null;
    }>>;
    private selected;
    query(input?: SemanticQuery, signal?: AbortSignal): Promise<SemanticEnvelope<{
        statements: SemanticStatement[];
        offset: number;
        limit: number;
        observedMatches: number;
        selection: {
            includeDerived: boolean;
            reviewState: "accepted" | "all" | "current" | "disputed" | "proposed" | "retracted" | "superseded" | "unreviewed";
        };
    }>>;
    explain(input: SemanticPage & {
        statementId: string;
    }, signal?: AbortSignal): Promise<SemanticEnvelope<{
        statement: SemanticStatement | null;
        predicate: SemanticPredicate | null;
        found: boolean;
        registeredPredicate: boolean;
        interpretation: string;
    }>>;
    validate(input?: SemanticPage, signal?: AbortSignal): Promise<SemanticEnvelope<{
        valid: boolean | null;
        issues: SemanticIssue[];
        reasoning: string;
        checks: string[];
    }>>;
    export(input: SemanticExportRequest, signal?: AbortSignal): Promise<SemanticEnvelope<{
        format: "shacl";
        namespace: string;
        document: Record<string, unknown>;
        offset: number;
        limit: number;
        totalTypes: number;
    }> | SemanticEnvelope<{
        format: "jsonld";
        namespace: string;
        document: Record<string, unknown>;
        offset: number;
        limit: number;
        observedMatches: number;
    }>>;
}

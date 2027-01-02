import type { EdgeType, Entity, ModelDocument, NodeType, Operation, Profile, Relationship } from "../contracts.js";
import type { SourceObject, SourceTypeSummary } from "./storage-contracts.js";
import type { ParsedFile } from "./transaction-preparation.js";
/** Source namespaces distinguish nodes from edges without changing their identities. */
export declare const sourceTypePattern: RegExp;
export declare const isDomainSourceType: (value: string) => boolean;
export declare const isAuthoredSourceType: (value: string) => boolean;
export interface DomainSourceDefinition extends SourceTypeSummary {
    kind: "entity" | "relationship";
    canonicalType: string;
    definition: NodeType | EdgeType;
}
/** The mounted notation supplies field descriptions; the domain owns each source. */
export declare function domainSourceDefinitions(profile: Profile): DomainSourceDefinition[];
export declare function domainSourceDefinition(type: string, profile: Profile): DomainSourceDefinition;
/** The file payload is authoritative, including records currently hidden by a view. */
export declare function domainSourceObjects(files: readonly ParsedFile[], profile: Profile): SourceObject[];
export declare function domainSourceSchema(type: string, profile: Profile, document: ModelDocument, storageId: string): Record<string, unknown>;
/**
 * Validate a complete create or a partial update against its complete source schema.
 * The writer supplies the freshly observed source after checking its checksum.
 * Only the transaction uses local type IDs; stored sources remain qualified.
 */
export declare function parseDomainSourceObject(type: string, input: unknown, profile: Profile, previous?: Record<string, unknown>): {
    kind: "entity";
    object: Entity;
    canonicalType: string;
} | {
    kind: "relationship";
    object: Relationship;
    canonicalType: string;
};
/** Source patches use ordinary domain operations and retain namespaces they do not address. */
export declare function domainSourceOperations(parsed: ReturnType<typeof parseDomainSourceObject>, document: ModelDocument, replace: boolean): Operation[];

import type { SourceListOptions, SourceObject, SourceReadOptions, SourceTypeSummary } from "#diagram/dot-local/storage-contracts.js";
import type { ModelService } from "#diagram/service.js";
import { type ObjectAddress } from "../subsystems/object-references.ts";
export { type ObjectAddress, objectReference } from "../subsystems/object-references.ts";
export type RelationEndpoint = ObjectAddress | {
    readonly relationId: string;
};
export interface StructreeSelection {
    readonly storageId?: string;
    readonly subsystem?: string;
}
/**
 * One application adapter for native objects and strict subsystem node/edge files.
 * Reads and mutations retain the existing source writer, receipts and workflow guards.
 * No object content is stored here and no view membership is created implicitly.
 */
export declare class StructreeObjectService {
    private readonly open;
    constructor(open: () => Promise<ModelService>);
    private backing;
    private requireType;
    types(selection?: StructreeSelection): Promise<{
        storageId: string;
        types: {
            name: string;
            directory: string;
            description: string;
            group: string;
            subsystem: string;
            kind: string;
        }[];
    }>;
    schema(type: string, selection?: StructreeSelection): Promise<{
        storageId: string;
        definition: SourceTypeSummary;
        schema: Record<string, unknown>;
    }>;
    get(address: ObjectAddress, selection?: StructreeSelection & SourceReadOptions): Promise<{
        storageId: string;
        reference: string;
        source: SourceObject;
    }>;
    list(options?: StructreeSelection & Omit<SourceListOptions, "sourceTypes">): Promise<{
        objects: SourceObject[];
        total: number;
        offset: number;
        limit: number;
        observationToken?: string;
        storageId: string;
    }>;
    create(type: string, object: Record<string, unknown>, body: string | undefined, selection?: StructreeSelection): Promise<import("#diagram/dot-local/storage-contracts.js").SourceMutationResult>;
    patch(address: ObjectAddress, request: {
        patch: Record<string, unknown>;
        expectedChecksum: string;
        body?: string;
    }, selection?: StructreeSelection): Promise<import("#diagram/dot-local/storage-contracts.js").SourceMutationResult>;
    delete(address: ObjectAddress, expectedChecksum: string, selection?: StructreeSelection): Promise<import("#diagram/dot-local/storage-contracts.js").SourceDeletionResult>;
    /** A generic edge is the existing canonical relation source, never a diagram-local link. */
    link(request: {
        id: string;
        source: RelationEndpoint;
        target: RelationEndpoint;
        relation?: "relates" | "depends-on" | "annotates" | "custom" | "is-the-same";
        verb?: string;
        label?: string;
    }, selection?: StructreeSelection): Promise<import("#diagram/dot-local/storage-contracts.js").SourceMutationResult>;
    relations(address: ObjectAddress, selection?: StructreeSelection & {
        direction?: "incoming" | "outgoing" | "both";
        limit?: number;
        offset?: number;
    }): Promise<{
        storageId: string;
        address: ObjectAddress;
        direction: "both" | "incoming" | "outgoing";
        total: number;
        limit: number;
        offset: number;
        relations: {
            metadata?: import("#diagram/contracts.js").ObjectMetadata;
            tags?: import("#diagram/contracts.js").ObjectTags;
            flex?: import("#diagram/contracts.js").FlexCard[];
            id: string;
            sourceId: string;
            targetId: string;
            sourcePortId?: string;
            targetPortId?: string;
            label?: string;
            properties: import("#diagram/contracts.js").Properties;
            assertion?: import("../subsystems/semantics/contracts.ts").AssertionAnnotation;
            type: string;
            address: {
                relationId: string;
            };
            representation: string;
        }[];
    }>;
}
export type StructreeObjectTypes = readonly SourceTypeSummary[];

import { Schema } from "effect";
export declare const KNOWLEDGE_GRAPH_LIMITS: Readonly<{
    batch: 50;
    page: 50;
    maxPage: 250;
    observations: 10;
    maxObservations: 200;
    scan: 2000;
    maxScan: 10000;
}>;
export declare const CreateEntitiesRequestSchema: Schema.Struct<{
    readonly entities: Schema.$Array<Schema.Struct<{
        readonly name: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly entityType: Schema.String;
        readonly observations: Schema.$Array<Schema.String>;
    }>>;
}>;
export declare const CreateRelationsRequestSchema: Schema.Struct<{
    readonly relations: Schema.$Array<Schema.Struct<{
        readonly from: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly to: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly relationType: Schema.String;
    }>>;
}>;
export declare const AddObservationsRequestSchema: Schema.Struct<{
    readonly observations: Schema.$Array<Schema.Struct<{
        readonly entityName: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly contents: Schema.$Array<Schema.String>;
    }>>;
}>;
export declare const DeleteEntitiesRequestSchema: Schema.Struct<{
    readonly entityNames: Schema.$Array<Schema.Union<readonly [Schema.String, Schema.String]>>;
}>;
export declare const DeleteObservationsRequestSchema: Schema.Struct<{
    readonly deletions: Schema.$Array<Schema.Struct<{
        readonly entityName: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly observations: Schema.$Array<Schema.String>;
    }>>;
}>;
export declare const DeleteRelationsRequestSchema: Schema.Struct<{
    readonly relations: Schema.$Array<Schema.Struct<{
        readonly from: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly to: Schema.Union<readonly [Schema.String, Schema.String]>;
        readonly relationType: Schema.String;
    }>>;
}>;
export declare const ReadGraphRequestSchema: Schema.Struct<{
    readonly observationLimit: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly entityTypes: Schema.optionalKey<Schema.$Array<Schema.String>>;
}>;
export declare const SearchNodesRequestSchema: Schema.Struct<{
    readonly observationLimit: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly query: Schema.String;
}>;
export declare const OpenNodesRequestSchema: Schema.Struct<{
    readonly observationLimit: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly names: Schema.$Array<Schema.Union<readonly [Schema.String, Schema.String]>>;
}>;
export type CreateEntitiesRequest = typeof CreateEntitiesRequestSchema.Type;
export type CreateRelationsRequest = typeof CreateRelationsRequestSchema.Type;
export type AddObservationsRequest = typeof AddObservationsRequestSchema.Type;
export type DeleteEntitiesRequest = typeof DeleteEntitiesRequestSchema.Type;
export type DeleteObservationsRequest = typeof DeleteObservationsRequestSchema.Type;
export type DeleteRelationsRequest = typeof DeleteRelationsRequestSchema.Type;
export type ReadGraphRequest = typeof ReadGraphRequestSchema.Type;
export type SearchNodesRequest = typeof SearchNodesRequestSchema.Type;
export type OpenNodesRequest = typeof OpenNodesRequestSchema.Type;

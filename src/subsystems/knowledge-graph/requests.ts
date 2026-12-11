import { Schema } from "effect";
import { KnowledgeObservationSchema } from "../../knowledge-graph-schema.ts";

export const KNOWLEDGE_GRAPH_LIMITS = Object.freeze({
  batch: 50,
  page: 50,
  maxPage: 250,
  observations: 10,
  maxObservations: 200,
  scan: 2_000,
  maxScan: 10_000,
});

const nonblank = (maximum: number) =>
  Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(maximum),
    Schema.makeFilter((value) => value.trim().length > 0, { message: "Supply nonblank text." }),
  );
const name = Schema.Union([
  nonblank(200),
  nonblank(700).check(Schema.isStartingWith("dot-local:")),
]);
const entityType = nonblank(100);
const relation = Schema.Struct({ from: name, to: name, relationType: nonblank(200) });
const batch = <S extends Schema.Constraint>(item: S) =>
  Schema.Array(item).check(Schema.isMaxLength(KNOWLEDGE_GRAPH_LIMITS.batch));
const observationBatch = batch(KnowledgeObservationSchema);

export const CreateEntitiesRequestSchema = Schema.Struct({
  entities: batch(Schema.Struct({ name, entityType, observations: observationBatch })),
});

export const CreateRelationsRequestSchema = Schema.Struct({ relations: batch(relation) });

export const AddObservationsRequestSchema = Schema.Struct({
  observations: batch(Schema.Struct({ entityName: name, contents: observationBatch })),
});

export const DeleteEntitiesRequestSchema = Schema.Struct({ entityNames: batch(name) });

export const DeleteObservationsRequestSchema = Schema.Struct({
  deletions: batch(Schema.Struct({ entityName: name, observations: observationBatch })),
});

export const DeleteRelationsRequestSchema = CreateRelationsRequestSchema;

const option = (minimum: number, maximum: number) =>
  Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum, maximum })));
const readOptions = {
  observationLimit: option(0, KNOWLEDGE_GRAPH_LIMITS.maxObservations),
  maxScan: option(1, KNOWLEDGE_GRAPH_LIMITS.maxScan),
};
const pageOptions = {
  limit: option(1, KNOWLEDGE_GRAPH_LIMITS.maxPage),
  offset: option(0, Number.MAX_SAFE_INTEGER),
};

export const ReadGraphRequestSchema = Schema.Struct({
  entityTypes: Schema.optionalKey(batch(entityType).check(Schema.isMinLength(1))),
  ...readOptions,
  ...pageOptions,
});

export const SearchNodesRequestSchema = Schema.Struct({
  query: Schema.String.check(Schema.isMaxLength(2048)),
  ...readOptions,
  ...pageOptions,
});

export const OpenNodesRequestSchema = Schema.Struct({ names: batch(name), ...readOptions });

export type CreateEntitiesRequest = typeof CreateEntitiesRequestSchema.Type;
export type CreateRelationsRequest = typeof CreateRelationsRequestSchema.Type;
export type AddObservationsRequest = typeof AddObservationsRequestSchema.Type;
export type DeleteEntitiesRequest = typeof DeleteEntitiesRequestSchema.Type;
export type DeleteObservationsRequest = typeof DeleteObservationsRequestSchema.Type;
export type DeleteRelationsRequest = typeof DeleteRelationsRequestSchema.Type;
export type ReadGraphRequest = typeof ReadGraphRequestSchema.Type;
export type SearchNodesRequest = typeof SearchNodesRequestSchema.Type;
export type OpenNodesRequest = typeof OpenNodesRequestSchema.Type;

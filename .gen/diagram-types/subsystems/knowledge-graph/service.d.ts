import type { ObjectFacade } from "../../lib/types.ts";
import { type AddObservationsRequest, type CreateEntitiesRequest, type CreateRelationsRequest, type DeleteEntitiesRequest, type DeleteObservationsRequest, type DeleteRelationsRequest } from "./requests.ts";
import { type GraphEdge, type GraphEntity, type GraphResult } from "./source.ts";
export { openNodes, readGraph, searchNodes } from "./reads.ts";
export declare function createEntities(facade: ObjectFacade, args: CreateEntitiesRequest, signal?: AbortSignal): Promise<GraphResult<{
    entities: GraphEntity[];
    skipped?: string[] | undefined;
}>>;
export declare function addObservations(facade: ObjectFacade, args: AddObservationsRequest, signal?: AbortSignal): Promise<GraphResult<{
    results: {
        entityName: string;
        addedObservations: string[];
    }[];
}>>;
export declare function deleteObservations(facade: ObjectFacade, args: DeleteObservationsRequest, signal?: AbortSignal): Promise<GraphResult<{
    success: true;
    message: string;
}>>;
export declare function createRelations(facade: ObjectFacade, args: CreateRelationsRequest, signal?: AbortSignal): Promise<GraphResult<{
    relations: GraphEdge[];
}>>;
export declare function deleteRelations(facade: ObjectFacade, args: DeleteRelationsRequest, signal?: AbortSignal): Promise<GraphResult<{
    success: true;
    message: string;
}>>;
export declare function deleteEntities(facade: ObjectFacade, args: DeleteEntitiesRequest, signal?: AbortSignal): Promise<GraphResult<{
    success: true;
    message: string;
}>>;

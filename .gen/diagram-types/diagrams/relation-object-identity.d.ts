import { type Entity, type TypeOrigin } from "./contracts.js";
export declare const RELATION_OBJECT_TYPE = "universal:relation";
export declare const isRelationObjectId: (id: string) => boolean;
/** One projection identity for an edge source in every view; never a second source ID. */
export declare function relationObjectId(relationshipId: string): string;
export declare function isRelationObjectType(type: (TypeOrigin & {
    id: string;
}) | undefined, fallbackSystemId?: string): boolean;
/** A relation object pointer can only address its exact backing edge. */
export declare function relationObjectSourceId(entity: Pick<Entity, "id" | "properties">): string | undefined;

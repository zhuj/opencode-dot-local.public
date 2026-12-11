import { type Entity, type Operation, type Profile, type Relationship } from "../contracts.js";
import { type EvolutionParameter, type EvolutionValues, type RecipeContext } from "./contracts.js";
export declare function fail(message: string, code?: string): never;
export declare const record: (value: unknown) => value is Record<string, unknown>;
export declare function textValue(values: EvolutionValues, key: string, optional?: boolean): string;
export declare function idValue(values: EvolutionValues, key: string): string;
export declare function localType(profile: Profile, id: string, kind?: "entity" | "relationship"): string;
export declare function typeId(profile: Profile, local: string, system: string, kind?: "entity" | "relationship"): string;
export declare function node(context: RecipeContext, id: string, types?: string[]): Entity;
export declare function edge(context: RecipeContext, id: string, types?: string[]): Relationship;
export declare function modeled(entity: Entity): void;
export declare function unused(context: RecipeContext, id: string): void;
export declare function nativeReference(entity: Entity, sourceType: string): string;
export declare const objectParameter: (id: string, label: string, types: string[], required?: boolean) => EvolutionParameter;
export declare const relationParameter: (id: string, label: string, types: string[], required?: boolean) => EvolutionParameter;
export declare const stringParameter: (id: string, label: string) => EvolutionParameter;
export declare const occurrenceParameters: EvolutionParameter[];
export interface EndpointMapping {
    relationshipId: string;
    sourceId?: string;
    targetId?: string;
    remove?: boolean;
}
export declare function endpointMappings(context: RecipeContext, values: EvolutionValues, key?: string): EndpointMapping[];
export declare function mappingOperations(context: RecipeContext, mappings: EndpointMapping[], newIds?: string[]): Operation[];
export declare function requireIncidentMappings(context: RecipeContext, removed: string[], mappings: EndpointMapping[]): void;
/** Presentation choices are explicit; ambiguous occurrences never get a guessed target. */
export declare function reconcileChangedOccurrences(context: RecipeContext, operations: Operation[], values: EvolutionValues): Operation[];
export declare function validateValues(parameters: EvolutionParameter[], raw: EvolutionValues): EvolutionValues;

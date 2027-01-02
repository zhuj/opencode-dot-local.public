import type { BaseObject, ObjectDefinition } from "./types.ts";
export declare class ObjectRegistry {
    private readonly entries;
    constructor(definitions?: readonly ObjectDefinition[]);
    get definitions(): readonly ObjectDefinition[];
    register<A extends BaseObject>(definition: ObjectDefinition<A>): this;
    /**
     * Checks that every relation target names a registered type. A target type may be
     * registered after the definition that names it, so this runs once the registry is
     * complete rather than at registration.
     */
    assertRelationTargets(): void;
    get(name: string): ObjectDefinition;
    decode(type: string, value: unknown): BaseObject;
    encode(type: string, value: unknown): Record<string, unknown>;
    jsonSchema(type: string): Record<string, unknown>;
}

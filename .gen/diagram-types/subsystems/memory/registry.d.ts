import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition } from "../../lib/types.ts";
import type { ObjectFieldsDefinition } from "../../object-fields/types.ts";
export declare const memoryDefinition: ObjectFieldsDefinition<"common">;
export declare const memoryDefinitions: readonly ObjectFieldsDefinition<"common">[];
export declare const createMemoryRegistry: () => ObjectRegistry;
/** A coincidentally named custom type must not acquire domain-specific tools. */
export declare function isMemoryDefinition(definition: ObjectDefinition): boolean;

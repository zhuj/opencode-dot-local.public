import { ObjectRegistry } from "./lib/registry.ts";
import type { ObjectFieldsDefinition } from "./object-fields/types.ts";
export { ObjectRegistry } from "./lib/registry.ts";
export declare const coreDefinitions: readonly ObjectFieldsDefinition[];
export declare const createCoreRegistry: () => ObjectRegistry;

import { ObjectRegistry } from "./lib/registry.ts";
import type { ObjectFieldsDefinition } from "./object-fields/types.ts";
import { coreSubsystemDefinitions } from "./subsystems/index.ts";

export { ObjectRegistry } from "./lib/registry.ts";

export const coreDefinitions: readonly ObjectFieldsDefinition[] = coreSubsystemDefinitions;

export const createCoreRegistry = (): ObjectRegistry => new ObjectRegistry(coreDefinitions);

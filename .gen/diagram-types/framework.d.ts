import { type CreateFrameworkOptions as LibraryFrameworkOptions, type ObjectFramework } from "./lib/framework.ts";
import type { ObjectRegistry } from "./lib/registry.ts";
import type { ObjectDefinition } from "./lib/types.ts";
export { type FrameworkEvent, ObjectFramework } from "./lib/framework.ts";
export type CreateFrameworkOptions = Omit<LibraryFrameworkOptions, "registry" | "definitions"> & {
    readonly registry?: ObjectRegistry;
    readonly definitions?: readonly ObjectDefinition[];
};
export declare function createFramework(options?: CreateFrameworkOptions): Promise<ObjectFramework>;

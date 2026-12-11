import { type Avoid } from "libavoid-js";
export interface SchematicRuntimeOptions {
    /** Explicit browser/worker URL. Bun otherwise uses a sibling binary or the installed package asset. */
    wasmUrl?: string;
}
export declare function configureSchematicRuntime(options: SchematicRuntimeOptions): void;
export declare function schematicAvoidRuntime(): Promise<Avoid>;

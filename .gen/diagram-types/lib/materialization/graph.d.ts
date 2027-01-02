import type { SemanticReference } from "../model/index.ts";
import type { ObjectDefinition, ReadDocument } from "../types.ts";
import type { Diagnostic } from "./types.ts";
export declare function validateGraph(documents: readonly ReadDocument[], definitions: readonly ObjectDefinition[]): {
    readonly diagnostics: Diagnostic[];
    readonly references: ReadonlyMap<string, readonly SemanticReference[]>;
};

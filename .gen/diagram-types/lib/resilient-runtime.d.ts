import { type SourceAccess } from "./source-access/index.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade } from "./types.ts";
export interface ResilientRuntimeOptions {
    readonly config: FrameworkConfig;
    readonly definitions: readonly ObjectDefinition[];
    /** Trusted host/test seam for an optional writer-capable facade. */
    readonly factory?: (signal: AbortSignal) => Promise<ObjectFacade>;
    /** Application-owned config keys carried through the strict schema verbatim. */
    readonly passthroughSections?: readonly string[];
}
/** Creates read-only source access before asynchronously starting its optional projection. */
export declare function createResilientRuntime(options: ResilientRuntimeOptions): Promise<SourceAccess>;

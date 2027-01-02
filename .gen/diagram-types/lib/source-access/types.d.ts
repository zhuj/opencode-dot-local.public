import type { SourceGraphSnapshot } from "../source-graph.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade, ReadObject, SearchSourceObservation } from "../types.ts";
import type { ReadBufferOperation } from "../vault/confined-filesystem.ts";
import type { SourceRetryReport } from "../vault/source-read-retry.ts";
export type { SourceIdentityAssurance } from "../types.ts";
export type { SourceRetryCode, SourceRetryReport } from "../vault/source-read-retry.ts";
export type SourceReadObject = ReadObject;
export type CapabilityReadiness = {
    readonly state: "idle";
} | {
    readonly state: "starting";
} | {
    readonly state: "ready";
} | {
    readonly state: "failed";
    readonly code: "CAPABILITY_START_FAILED";
} | {
    readonly state: "closed";
};
export interface SourceAccessOptions {
    readonly config: FrameworkConfig;
    readonly definitions: readonly ObjectDefinition[];
    /**
     * Creates the optional derived/writer facade. On successful resolution, ownership of its
     * resources transfers to SourceAccess. Its close() must cancel and drain delegated operations
     * before disposing resources. SourceAccess tracks source reads and factory startup only; calls
     * forwarded to this facade remain the delegate's responsibility to track and drain.
     */
    readonly factory?: (signal: AbortSignal) => Promise<ObjectFacade>;
    /** Opt in only when this host uses the native journal at the admitted source root. */
    readonly nativeWriteReceipts?: boolean;
    /** Optional positional read adapter for source files; it must not mutate source. */
    readonly readBuffer?: ReadBufferOperation;
    /**
     * Application-owned config keys carried through the public facade verbatim.
     * The library never interprets these values; they are only re-exposed.
     */
    readonly passthroughSections?: readonly string[];
}
export interface SourceAccess extends ObjectFacade {
    get(type: string, id: string, signal?: AbortSignal): Promise<SourceReadObject>;
    observeSearchSources(type: string, signal?: AbortSignal): Promise<SearchSourceObservation>;
    sourceGraph(signal?: AbortSignal, types?: readonly string[]): Promise<SourceGraphSnapshot>;
    status(): Record<string, unknown> & {
        readonly sourceRecovery?: SourceRetryReport;
    };
    readiness(): CapabilityReadiness;
    whenReady(): Promise<void>;
}
export declare function snapshotDefinitions(definitions: readonly ObjectDefinition[]): readonly ObjectDefinition[];
export declare function snapshotConfig(config: FrameworkConfig): FrameworkConfig;

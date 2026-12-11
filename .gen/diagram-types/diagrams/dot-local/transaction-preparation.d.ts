import { type Diagnostic, type ModelDocument, type ModelTransactionOptions, type Profile } from "../contracts.js";
import { type StorageConfig } from "./config.js";
import type { SourcePerformanceTrace } from "./performance.js";
import type { SourceChange, SourceEntry } from "./source-files.js";
/** Removing an edge must not silently detach annotations or occurrences of that edge object. */
export declare function assertRelationObjectReferences(previous: ModelDocument, updated: ModelDocument): void;
export interface ParsedFile extends SourceEntry {
    readonly kind: "entity" | "relationship" | "view" | "config" | "annotation";
    readonly data: unknown;
    readonly key: string;
}
export declare function preparedSourceData(change: SourceChange): Pick<ParsedFile, "kind" | "key" | "data"> | undefined;
interface ModelReadSet {
    readonly storageId: string;
    readonly document: ModelDocument;
    readonly profile: Pick<Profile, "nodeTypes" | "edgeTypes"> & {
        readonly id?: string;
    };
    readonly issues: readonly Diagnostic[];
    readonly files: readonly ParsedFile[];
    readonly format: StorageConfig["modeler"]["format"];
    readonly nativeNodes: ReadonlySet<string>;
    readonly nativeEdges: ReadonlySet<string>;
    /** Includes identities kept by the native source even when they have no visible node. */
    readonly retainedNodes: ReadonlySet<string>;
}
export declare const allLayoutKey = "@all";
export declare const filenameFor: (directory: string, id: string, format: string) => string;
export declare const allLayoutSource: (layout: ModelDocument["allLayout"]) => {
    kind: string;
    nodes: Record<string, import("../contracts.js").Bounds>;
    edges: Record<string, import("../contracts.js").EdgeGeometry>;
    layout?: import("../contracts.js").ViewLayoutSettings | undefined;
    nodeHints?: Record<string, import("../contracts.js").NodeLayoutHint> | undefined;
};
/** Prepare exact source changes, including retained ownership, without a mount or writer. */
export declare function planModelChanges(base: ModelReadSet, transform: (document: ModelDocument) => ModelDocument, options?: ModelTransactionOptions, performanceTrace?: SourcePerformanceTrace): SourceChange[];
export {};

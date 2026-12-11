import { type RepairOptions, type RepairResult } from "../../lib/json-repair/index.ts";
import type { ObjectDefinition, ReadObject, SyncIssue } from "../../lib/types.ts";
export type { FrameworkConfigInput } from "../../lib/config.ts";
export { FrameworkError } from "../../lib/errors.ts";
export type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
export { quoteIdentifier } from "../../lib/sqlite/filter.ts";
export { booleanConverter, type Column, Database, type DatabaseConfig, Filter, type SqlValue, Table, type WhereFilter, } from "../../lib/sqlite/public.ts";
export type { ReadObject } from "../../lib/types.ts";
export { WatchLifecycle } from "../../lib/vault/watch-lifecycle.ts";
export { coreDefinitions } from "../../registry.ts";
export { withWorkflowGuards } from "../../subsystems/workflows/mutations.ts";
export { registerWorkflowHostContext } from "../../subsystems/workflows/workflow-profiles.ts";
export declare const supportsSourceLifecycle: (type: string) => boolean;
export declare const decodeSourceObject: (type: string, value: unknown) => import("../../lib/types.ts").BaseObject;
export declare const encodeSourceObject: (type: string, value: unknown) => Record<string, unknown>;
/** Source forms and projections use the encoded schema of the current native definition. */
export declare function sourceSchema(type: string): Record<string, unknown>;
/** Project the supplied source observation without rereading its files. */
export declare function projectSourceGraph(objects: readonly ReadObject[], definitions: readonly ObjectDefinition[], options: {
    readonly complete?: boolean;
    readonly issues?: readonly SyncIssue[];
}): import("./native.ts").SourceGraphSnapshot;
/** Only return an encoded candidate after the native codec and registry accept it. */
export declare function repairSourceObject(type: string, input: string | object, options?: RepairOptions): Promise<RepairResult>;

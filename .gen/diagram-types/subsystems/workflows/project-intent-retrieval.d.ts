import type { ObjectListResult, ReadObject } from "../../lib/types.ts";
import { type IntentProject } from "./project-intent-scope.ts";
interface IntentInventory {
    readonly type: string;
    readonly objects: readonly ReadObject[];
    readonly complete: boolean;
    readonly page?: ObjectListResult;
    readonly error?: string;
}
/** Project comparison projects decoded native records only; citations are not executed or verified. */
export declare function projectIntentSections(input: {
    readonly root: IntentProject;
    readonly projects: ReadonlyMap<string, IntentProject>;
    readonly scoped: ReadonlyMap<string, IntentProject>;
    readonly inventories: readonly IntentInventory[];
    readonly projectScopeComplete: boolean;
    readonly depthLimit: number;
    readonly scanLimit: number;
    readonly signal?: AbortSignal;
}): {
    candidates: {
        group: string;
        value: Record<string, unknown>;
    }[];
    diagnostics: Readonly<Record<string, unknown>>[];
    omissions: Record<string, number>;
    coverage: {
        mode: string;
        index: {
            used: boolean;
            freshness: string;
        };
        sourceComplete: boolean;
        complete: boolean;
        unresolvedReferences: number;
        referenceScanLimitPerRecord: number;
        limits: {
            intentRecords: number;
            intentRelations: number;
            intentUnlinked: number;
            intentUncertain: number;
        };
    };
};
export {};

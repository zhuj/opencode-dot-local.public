import type { ObjectRef, SemanticReference } from "../../lib/model/index.ts";
import type { ReadObject } from "../../lib/types.ts";
import type { Project } from "../structree/schemas/project.ts";
export declare const projectIntentDefinitions: import("../structree/types.ts").StructreeDefinition[];
export declare const INTENT_RELATION_SCAN_LIMIT = 256;
export interface IntentProject {
    readonly source: ReadObject;
    readonly object: Project;
}
export type IntentSource = ReadObject & {
    readonly partial?: false;
};
export type IntentDiagnostic = Readonly<Record<string, unknown>>;
export type IntentScopeState = "scoped" | "outside-scope" | "unlinked" | "uncertain";
export interface IntentMembership {
    readonly state: IntentScopeState;
    readonly projectIds: readonly string[];
}
export interface IntentNode {
    readonly source: IntentSource;
    readonly references: readonly SemanticReference[];
    readonly membership: IntentMembership;
}
export declare const sourceRef: (source: ReadObject) => ObjectRef;
export declare const intentKey: (ref: ObjectRef) => string;
export declare function ownField(value: unknown, path: string): unknown;
export declare function intentAncestors(input: {
    readonly root: IntentProject;
    readonly projects: ReadonlyMap<string, IntentProject>;
    readonly depthLimit: number;
}): {
    ancestors: IntentProject[];
    diagnosis: {
        code: string | undefined;
        type: string;
        id: string;
    };
} | {
    diagnosis?: undefined;
    ancestors: IntentProject[];
};
export declare function classifyIntent(input: {
    readonly byType: ReadonlyMap<string, readonly ReadObject[]>;
    readonly projects: ReadonlyMap<string, IntentProject>;
    readonly applicable: ReadonlySet<string>;
    readonly signal?: AbortSignal;
}): {
    nodes: IntentNode[];
    bindings: Map<string, IntentMembership>;
    diagnostics: Readonly<Record<string, unknown>>[];
    omittedReferences: number;
};

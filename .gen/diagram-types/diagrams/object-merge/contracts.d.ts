import type { JsonValue } from "../../subsystems/domain-objects/contracts.js";
import type { Diagnostic, ModelDocument, Operation, Profile } from "../contracts.js";
export interface ObjectMergeGuard {
    expectedRevision: number;
    expectedChecksum: string;
}
export interface IdentityAliases {
    version: 1;
    entities: Record<string, string>;
    relationships: Record<string, string | null>;
}
export type ObjectMergeResolution = {
    choice: "member";
    memberId: string;
} | {
    choice: "value";
    value: JsonValue;
} | {
    choice: "omit";
} | {
    choice: "retain";
} | {
    choice: "drop";
} | {
    choice: "replace-expression";
    expression: string;
} | {
    choice: "retain-source";
} | {
    choice: "materialize-source";
};
export type ObjectMergeResolutionChoice = ObjectMergeResolution["choice"];
export type ObjectMergeResolutions = Record<string, ObjectMergeResolution>;
export interface ObjectMergeValue {
    memberId: string;
    label?: string;
    present: boolean;
    value?: JsonValue;
}
export interface ObjectMergeConflict {
    id: string;
    kind: "field" | "relationship" | "source" | "native" | "reference";
    code: string;
    objectId: string;
    path: string[];
    message: string;
    values: ObjectMergeValue[];
    allowedChoices: ObjectMergeResolutionChoice[];
    resolution?: ObjectMergeResolution;
    resolved: boolean;
    viewId?: string;
    sourceId?: string;
}
export interface ObjectMergeGroup {
    survivorId: string;
    /** The survivor is included automatically. At least one other active member is required. */
    memberIds: string[];
    /** False/absent permits an explicitly reviewed group without an equivalence assertion. */
    requireEquivalence?: boolean;
}
export interface ObjectMergeRequest extends ObjectMergeGuard {
    groups: ObjectMergeGroup[];
    resolutions?: ObjectMergeResolutions;
}
export type EquivalenceChangeRequest = ObjectMergeGuard & {
    resolutions?: ObjectMergeResolutions;
} & ({
    action: "join";
    memberIds: string[];
}
/** Detach the selected block from the remainder; preserve links inside the block. */
 | {
    action: "detach";
    memberIds: string[];
}
/** Every member of the selected class must occur in exactly one nonempty partition. */
 | {
    action: "split";
    classMemberId: string;
    partitions: string[][];
});
export interface CanonicalObjectType {
    key: string;
    systemId: string;
    version?: string;
    localTypeId: string;
    sourceKind: "modeled" | "dot-local";
    typeId: string;
}
export interface EquivalentObject {
    id: string;
    label: string;
    type: string;
    canonicalType: CanonicalObjectType;
}
export interface EquivalentMergeGroup {
    canonicalType: CanonicalObjectType;
    memberIds: string[];
}
export interface EquivalenceClass {
    id: string;
    memberIds: string[];
    members: EquivalentObject[];
    relationshipIds: string[];
    mergeGroups: EquivalentMergeGroup[];
}
export interface ObjectMergeChange {
    kind: "entity" | "relationship" | "view" | "source" | "reference" | "alias";
    action: "create" | "update" | "remove" | "rewire" | "coalesce" | "materialize";
    id: string;
    message: string;
    memberIds?: string[];
    viewId?: string;
    sourceId?: string;
}
export interface ObjectMergeLineage {
    entities: Record<string, string>;
    relationships: Record<string, string | null>;
}
export interface ObjectMergePlan {
    kind: "merge" | "equivalence" | "conversion";
    valid: boolean;
    changed: boolean;
    /** Exact proposed state. Revision is unchanged; the guarded writer increments once. */
    proposed: ModelDocument;
    operations: Operation[];
    groups: ObjectMergeGroup[];
    conflicts: ObjectMergeConflict[];
    unresolvedConflictIds: string[];
    entityAliases: Record<string, string>;
    relationshipAliases: Record<string, string | null>;
    /** Per-view old occurrence ID to retained occurrence ID, or null when consumed. */
    occurrenceAliases: Record<string, {
        nodes: Record<string, string>;
        edges: Record<string, string | null>;
    }>;
    changes: ObjectMergeChange[];
    warnings: string[];
    diagnostics: Diagnostic[];
    lineage: ObjectMergeLineage;
}
/** Pure semantic projection supplied by the native atomic-store adapter. Views are repaired by core.
 * The adapter preserves intrinsic survivor/source identity and validates declared native references.
 */
export interface NativeMergeProjection {
    document: ModelDocument;
    relationshipAliases: Record<string, string | null>;
    /** Raw view files may contain unrelated members omitted by the current source projection. */
    preserveUnobservedViewMembers?: boolean;
    conflicts?: ObjectMergeConflict[];
    warnings?: string[];
    changes?: ObjectMergeChange[];
    diagnostics?: Diagnostic[];
}
export interface ObjectMergeOptions {
    nativeProjection?: NativeMergeProjection;
}
export interface MergeJsonContext {
    kind: ObjectMergeConflict["kind"];
    objectId: string;
    path?: string[];
    resolutions?: ObjectMergeResolutions;
    /** Keys whose arrays explicitly represent unordered references, never arbitrary text. */
    setPaths?: readonly string[];
}
export interface MergeJsonResult {
    present: boolean;
    value?: JsonValue;
    conflicts: ObjectMergeConflict[];
}
export interface EquivalenceOptions {
    includeSingletons?: boolean;
    memberId?: string;
}
export type ObjectMergePlanner = (document: ModelDocument, profile: Profile, request: ObjectMergeRequest, options?: ObjectMergeOptions) => ObjectMergePlan;

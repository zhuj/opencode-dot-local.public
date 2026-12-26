import type { Diagnostic, Entity, ModelDocument, ModelSnapshot, Operation, Profile, Relationship } from "../contracts.js";
import type { SourceObject, StorageBackend } from "../dot-local/storage-contracts.js";
export type EvolutionValues = Record<string, unknown>;
export interface EvolutionParameter {
    id: string;
    label: string;
    kind: "object" | "objects" | "string" | "number" | "boolean" | "select" | "mapping";
    description?: string;
    required?: boolean;
    default?: unknown;
    objectKind?: "entity" | "relationship";
    types?: string[];
    options?: {
        value: string;
        label: string;
    }[];
    /** Mapping rows select existing relationships and their explicit replacement endpoints. */
    mapping?: {
        relationshipTypes?: string[];
        targetTypes?: string[];
        fields: string[];
    };
    maxLength?: number;
    min?: number;
    max?: number;
}
export interface ModelChangeRecipeDescriptor {
    id: string;
    version: number;
    systemId: "safe" | "archimate" | "common";
    label: string;
    description: string;
    parameters: EvolutionParameter[];
    documentation?: {
        label: string;
        url: string;
    }[];
}
export interface NativePatchIntent {
    entityId: string;
    /** Top-level encoded source fields. Relations are merged with the observed authoritative record. */
    fields?: Record<string, unknown>;
    relations?: Record<string, string | string[] | null>;
}
export interface RecipeResult {
    operations: Operation[];
    nativePatches?: NativePatchIntent[];
    warnings?: string[];
    lineage?: {
        kind: "split" | "merge" | "replacement";
        from: string[];
        to: string[];
    }[];
}
export interface RecipeContext {
    document: ModelDocument;
    profile: Profile;
}
export interface ModelChangeRecipe extends ModelChangeRecipeDescriptor {
    build(context: RecipeContext, values: EvolutionValues): RecipeResult;
}
export interface EvolutionGuard {
    expectedRevision: number;
    expectedChecksum: string;
}
export interface ModelChangeRequest extends EvolutionGuard {
    recipeId: string;
    version?: number;
    values: EvolutionValues;
}
export interface OperationChangeRequest extends EvolutionGuard {
    operations: Operation[];
}
export interface EvolutionValue {
    exists: boolean;
    value?: unknown;
}
export interface EvolutionDifference {
    id: string;
    layer: "semantic" | "membership" | "geometry" | "definition";
    objectKind: "entity" | "relationship" | "view" | "model";
    objectId: string;
    action: "add" | "remove" | "change";
    path: string[];
    before: EvolutionValue;
    after: EvolutionValue;
}
export interface EvolutionDiff {
    changes: EvolutionDifference[];
    counts: Record<EvolutionDifference["layer"], number>;
    complete: true;
    comparisonScope?: "whole-model" | "captured-identities";
    warnings?: string[];
}
export interface PreparedNativePatch {
    entityId: string;
    sourceType: string;
    sourceId: string;
    expectedChecksum: string;
    patch: Record<string, unknown>;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    unsetPaths?: string[][];
}
export interface ModelChangePreview {
    valid: boolean;
    previewId?: string;
    target: {
        kind: "live" | "scenario";
        id: string;
    };
    baseRevision: number;
    baseChecksum: string;
    profileChecksum: string;
    recipe?: Pick<ModelChangeRecipeDescriptor, "id" | "version" | "label">;
    operations: Operation[];
    nativePatches: PreparedNativePatch[];
    diff: EvolutionDiff;
    warnings: string[];
    diagnostics: Diagnostic[];
    proposed?: ModelDocument;
    lineage?: RecipeResult["lineage"];
    expiresAt?: string;
}
export interface EvolutionApplyRequest extends EvolutionGuard {
    previewId: string;
}
export interface EvolutionApplyResult {
    before?: ModelSnapshot;
    snapshot?: ModelSnapshot;
    scenario?: EvolutionScenario;
    committed: boolean;
    replayed?: boolean;
    native?: {
        sourceType: string;
        sourceId: string;
        checksum: string;
    };
    projection?: {
        status: "fresh" | "blocked";
        code?: string;
        message?: string;
    };
}
export type SnapshotScope = {
    kind: "model";
} | {
    kind: "view";
    viewId: string;
};
export interface CaptureSnapshotRequest extends EvolutionGuard {
    name: string;
    scope: SnapshotScope;
    note?: string;
}
export interface SnapshotCoverage {
    scope: SnapshotScope;
    modelComplete: boolean;
    capturedComplete: boolean;
    sourceHealth: "complete" | "partial" | "unknown";
    captured: {
        entities: number;
        relationships: number;
        views: number;
    };
    observed: {
        entities: number;
        relationships: number;
        views: number;
    };
    omitted: {
        entities: number;
        relationships: number;
        views: number;
    };
    warnings: string[];
}
export interface EvolutionSnapshot {
    schemaVersion: 1;
    kind: "snapshot";
    id: string;
    name: string;
    note?: string;
    createdAt: string;
    modelId: string;
    modelRevision: number;
    modelChecksum: string;
    checksum: string;
    profile: Profile;
    document: ModelDocument;
    coverage: SnapshotCoverage;
    /** Exact encoded native records where available; never loaded from live storage during historical reads. */
    nativeSources: Record<string, SourceObject>;
    nativeSchemas: Record<string, Record<string, unknown>>;
}
export interface EvolutionScenario {
    schemaVersion: 1;
    kind: "scenario";
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
    sourceSnapshotId: string;
    modelId: string;
    revision: number;
    checksum: string;
    profile: Profile;
    document: ModelDocument;
    coverage: SnapshotCoverage;
    nativeSources: Record<string, SourceObject>;
    nativeSchemas: Record<string, Record<string, unknown>>;
    lineage: NonNullable<RecipeResult["lineage"]>;
}
export type EvolutionArtifactSummary = Pick<EvolutionSnapshot, "id" | "name" | "createdAt" | "modelId" | "checksum"> & {
    kind: "snapshot" | "scenario";
    revision?: number;
    sourceSnapshotId?: string;
    scope: SnapshotScope;
    modelComplete: boolean;
};
export type EvolutionStateRef = {
    kind: "live";
    modelId: string;
} | {
    kind: "snapshot";
    snapshotId: string;
} | {
    kind: "scenario";
    scenarioId: string;
};
export interface MergeConflict {
    id: string;
    layer: EvolutionDifference["layer"];
    objectKind: EvolutionDifference["objectKind"];
    objectId: string;
    path: string[];
    baseline: EvolutionValue;
    current: EvolutionValue;
    scenario: EvolutionValue;
    reason: "both-changed" | "delete-modify" | "add-add";
}
export type MergeResolution = {
    choice: "current" | "scenario" | "baseline";
} | {
    choice: "custom";
    value?: unknown;
    delete?: boolean;
};
export interface ScenarioMergeRequest {
    resolutions?: Record<string, MergeResolution>;
    expectedRevision?: number;
    expectedChecksum?: string;
    expectedScenarioRevision?: number;
    expectedScenarioChecksum?: string;
}
export interface ScenarioMergePreview extends ModelChangePreview {
    scenarioId: string;
    scenarioRevision: number;
    scenarioChecksum: string;
    snapshotId: string;
    conflicts: MergeConflict[];
    unresolvedConflictIds: string[];
}
export interface ScenarioMergeApplyRequest extends EvolutionApplyRequest {
    expectedScenarioRevision: number;
    expectedScenarioChecksum: string;
}
export interface ModelEvolutionOptions {
    artifactDirectory: string;
    nativeSources?: StorageBackend;
    maxArtifactBytes?: number;
    maxArtifacts?: number;
    maxEntities?: number;
    maxRelationships?: number;
    maxViews?: number;
    maxChanges?: number;
    previewTtlMs?: number;
    now?: () => number;
    maxPreviewBytes?: number;
    maxPendingBytes?: number;
}
export interface ObjectOption {
    id: string;
    label: string;
    type: string;
    kind: "entity" | "relationship";
    native: boolean;
}
export interface EvolutionCatalog {
    recipes: ModelChangeRecipeDescriptor[];
    objects: ObjectOption[];
    revision: number;
    checksum: string;
}
export declare const isNativeEntity: (entity: Entity) => boolean;
export declare const isNativeRelationship: (edge: Relationship, profile: Profile) => boolean;

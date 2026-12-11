import { z } from "zod";
import type { FrameworkConfig } from "../../lib/types.ts";
import { type ModelDocument } from "../contracts.js";
import { type GitSyncConfig } from "./git-sync.js";
export declare const STORAGE_CONFIG_FILE = ".local.yaml";
declare const sourceScopeSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    version: z.ZodLiteral<1>;
    kind: z.ZodLiteral<"project">;
    primaryModelId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    version: z.ZodLiteral<1>;
    kind: z.ZodLiteral<"isolated">;
}, z.core.$strict>], "kind">;
export type SourceScopeBinding = z.infer<typeof sourceScopeSchema>;
declare const modelerSchema: z.ZodObject<{
    schemaVersion: z.ZodDefault<z.ZodLiteral<1>>;
    id: z.ZodString;
    name: z.ZodString;
    revision: z.ZodDefault<z.ZodNumber>;
    managedBy: z.ZodOptional<z.ZodLiteral<"glsp-modeler">>;
    sourceScope: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        version: z.ZodLiteral<1>;
        kind: z.ZodLiteral<"project">;
        primaryModelId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        version: z.ZodLiteral<1>;
        kind: z.ZodLiteral<"isolated">;
    }, z.core.$strict>], "kind">>;
    profile: z.ZodDefault<z.ZodObject<{
        id: z.ZodString;
        version: z.ZodString;
    }, z.core.$strict>>;
    systems: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        version: z.ZodString;
    }, z.core.$strict>>>;
    flexCardTypes: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<Record<string, import("../contracts.js").FlexCardType>, unknown>>>;
    identityAliases: z.ZodOptional<z.ZodType<import("../object-merge/contracts.ts").IdentityAliases, unknown, z.core.$ZodTypeInternals<import("../object-merge/contracts.ts").IdentityAliases, unknown>>>;
    format: z.ZodDefault<z.ZodEnum<{
        json: "json";
        yaml: "yaml";
    }>>;
    debounceMs: z.ZodDefault<z.ZodNumber>;
    rescanIntervalMs: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>;
export interface StorageConfig extends Record<string, unknown> {
    root: string;
    modeler: z.infer<typeof modelerSchema>;
    git: GitSyncConfig;
    sqlite: Record<string, unknown>;
    embeddings: Record<string, unknown>;
}
export declare function storagePath(input: string): string;
export declare function withinStorage(root: string, input: string): string;
export declare function parseSourceData(contents: string, filename: string): unknown;
export declare function sourceText(value: unknown, filename: string): string;
export declare function newStorageConfig(root: string, document?: ModelDocument, sourceScope?: SourceScopeBinding): StorageConfig;
export declare function parseStorageConfig(contents: string, root: string, trustRuntime?: boolean): StorageConfig;
/** Automatic admission never treats an authored custom root as the default vault. */
export declare function discoveredStorageConfig(contents: string, root: string, id: string): StorageConfig | undefined;
/** Runtime policy must never be serialized as the authored manifest. */
export declare function sourceWithModel(contents: string, model: ModelDocument): string;
/** Pass only upstream configuration keys. Application metadata remains in the same file. */
export declare function frameworkConfig(config: StorageConfig, root: string): Record<string, unknown>;
/** Effective native configuration for a model that owns its own sources. */
export declare function isolatedFrameworkConfig(config: StorageConfig, root: string, trustRuntime: boolean): FrameworkConfig;
export {};

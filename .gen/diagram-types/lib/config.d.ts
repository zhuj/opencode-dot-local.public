import { Schema } from "effect";
import type { EmbeddingConfig, FrameworkConfig } from "./types.ts";
export declare const LOCAL_STATE_RELATIVE_DIRECTORY = ".local";
export declare const LOCAL_LOCK_RELATIVE_PATH = ".local/.object-mcp-lock.sqlite";
export declare const LOCAL_CONFIG_RELATIVE_PATH = ".local/.config.yaml";
export declare const McpInputRepairConfigSchema: Schema.Struct<{
    readonly enabled: Schema.Boolean;
    readonly syntax: Schema.Boolean;
    readonly fuzzyKeys: Schema.Boolean;
    readonly coerceTypes: Schema.Boolean;
    readonly inferWrappers: Schema.Boolean;
    readonly splitArrays: Schema.Boolean;
    readonly maxKeyDistance: Schema.Int;
    readonly minConfidence: Schema.Finite;
    readonly maxDepth: Schema.Int;
    readonly maxNodes: Schema.Int;
    readonly maxInputBytes: Schema.Int;
    readonly maxRepairs: Schema.Int;
}>;
export declare const FrameworkConfigSchema: Schema.Struct<{
    readonly root: Schema.NonEmptyString;
    readonly sqlite: Schema.Struct<{
        readonly path: Schema.NonEmptyString;
        readonly driver: Schema.Literals<readonly ["better-sqlite3", "bun"]>;
        readonly busyTimeoutMs: Schema.Int;
        readonly extensionPath: Schema.optionalKey<Schema.NonEmptyString>;
        readonly customSQLite: Schema.optionalKey<Schema.NonEmptyString>;
        readonly lockPath: Schema.optionalKey<Schema.NonEmptyString>;
    }>;
    readonly embeddings: Schema.Union<readonly [Schema.Struct<{
        readonly provider: Schema.Literal<"disabled">;
    }>, Schema.Struct<{
        readonly provider: Schema.Literal<"onnx">;
        readonly model: Schema.NonEmptyString;
        readonly revision: Schema.NonEmptyString;
        readonly dimensions: Schema.Int;
        readonly dtype: Schema.Literals<readonly ["q8", "fp32", "fp16", "q4"]>;
        readonly device: Schema.Literals<readonly ["cpu", "cuda"]>;
        readonly cacheDir: Schema.NonEmptyString;
        readonly localFilesOnly: Schema.Boolean;
        readonly queryPrefix: Schema.String;
        readonly documentPrefix: Schema.String;
        readonly maxTokens: Schema.Int;
        readonly batchSize: Schema.Int;
    }>, Schema.Struct<{
        readonly provider: Schema.Literal<"openai">;
        readonly model: Schema.NonEmptyString;
        readonly dimensions: Schema.Int;
        readonly baseUrl: Schema.NonEmptyString;
        readonly apiKeyEnv: Schema.String;
        readonly apiKey: Schema.optionalKey<Schema.String>;
        readonly batchSize: Schema.Int;
        readonly timeoutMs: Schema.Int;
        readonly retries: Schema.Int;
        readonly maxInputBytes: Schema.Int;
        readonly queryPrefix: Schema.String;
        readonly documentPrefix: Schema.String;
    }>]>;
    readonly chunking: Schema.Struct<{
        readonly size: Schema.Int;
        readonly overlap: Schema.Finite;
    }>;
    readonly sync: Schema.Struct<{
        readonly watch: Schema.Boolean;
        readonly confinement: Schema.Literals<readonly ["auto", "descriptor", "portable"]>;
        readonly allowedSymlinkRoots: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly confineSourceDirectories: Schema.optionalKey<Schema.Boolean>;
        readonly debounceMs: Schema.Int;
        readonly rescanIntervalMs: Schema.Int;
        readonly maxFileBytes: Schema.Int;
        readonly maxScanTotalCharacters: Schema.Int;
        readonly concurrency: Schema.Int;
        readonly maxEmbeddingDocumentsPerRefresh: Schema.optionalKey<Schema.Int>;
        readonly lockTimeoutMs: Schema.Int;
    }>;
    readonly search: Schema.Struct<{
        readonly defaultTopN: Schema.Int;
        readonly maxTopN: Schema.Int;
        readonly candidateMultiplier: Schema.Int;
        readonly rrfK: Schema.Int;
        readonly fulltextWeight: Schema.Finite;
        readonly semanticWeight: Schema.Finite;
        readonly maxMatchCharacters: Schema.Int;
    }>;
    readonly server: Schema.Struct<{
        readonly name: Schema.NonEmptyString;
        readonly version: Schema.NonEmptyString;
    }>;
    readonly writes: Schema.Struct<{
        readonly checksumGuard: Schema.Boolean;
    }>;
    readonly journalRetention: Schema.Struct<{
        readonly enabled: Schema.Boolean;
        readonly maxCount: Schema.Int;
        readonly maxAgeDays: Schema.Int;
    }>;
    readonly mcp: Schema.Struct<{
        readonly inputRepair: Schema.Struct<{
            readonly enabled: Schema.Boolean;
            readonly syntax: Schema.Boolean;
            readonly fuzzyKeys: Schema.Boolean;
            readonly coerceTypes: Schema.Boolean;
            readonly inferWrappers: Schema.Boolean;
            readonly splitArrays: Schema.Boolean;
            readonly maxKeyDistance: Schema.Int;
            readonly minConfidence: Schema.Finite;
            readonly maxDepth: Schema.Int;
            readonly maxNodes: Schema.Int;
            readonly maxInputBytes: Schema.Int;
            readonly maxRepairs: Schema.Int;
        }>;
    }>;
}>;
export declare const defaultConfig: FrameworkConfig;
/** The explicit writer assertion, never the legacy derived proposal. */
export declare function authoredCoordinatorPath(config: FrameworkConfig): string | undefined;
export type FrameworkConfigInput = {
    readonly root?: string;
    readonly sqlite?: Partial<FrameworkConfig["sqlite"]>;
    readonly embeddings?: {
        readonly provider: "disabled";
    } | ({
        readonly provider: "onnx";
    } & Partial<Extract<EmbeddingConfig, {
        provider: "onnx";
    }>>) | ({
        readonly provider: "openai";
    } & Partial<Extract<EmbeddingConfig, {
        provider: "openai";
    }>>);
    readonly chunking?: Partial<FrameworkConfig["chunking"]>;
    readonly sync?: Partial<FrameworkConfig["sync"]>;
    readonly search?: Partial<FrameworkConfig["search"]>;
    readonly server?: Partial<FrameworkConfig["server"]>;
    readonly writes?: Partial<FrameworkConfig["writes"]>;
    readonly journalRetention?: Partial<NonNullable<FrameworkConfig["journalRetention"]>>;
    readonly mcp?: {
        readonly inputRepair?: Partial<FrameworkConfig["mcp"]["inputRepair"]>;
    };
};
export interface DefineConfigOptions {
    /**
     * Application-owned keys to carry through the strict application-agnostic
     * schema verbatim. The library performs no validation on these sections;
     * callers that pass them are responsible for interpreting the value.
     */
    readonly passthroughSections?: readonly string[];
}
export declare function defineConfig(input?: FrameworkConfigInput, baseDirectory?: string, options?: DefineConfigOptions): FrameworkConfig;
export interface LoadConfigOptions {
    readonly projectRoot?: string;
    readonly localConfigFile?: string | null;
    /** Application-owned keys of the same kind as DefineConfigOptions; carried through verbatim. */
    readonly passthroughSections?: readonly string[];
}
export declare function loadConfig(filename: string, options?: LoadConfigOptions): Promise<FrameworkConfig>;
/**
 * Loads the built-in defaults with the optional local override layer applied.
 * The CLI uses it when no `--config` file is given, so a project needs no
 * configuration file to run the server.
 */
export declare function loadDefaultConfig(options?: LoadConfigOptions): Promise<FrameworkConfig>;

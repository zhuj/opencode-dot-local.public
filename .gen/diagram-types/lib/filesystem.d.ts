import type { ObjectRegistry } from "./registry.ts";
import { type StorageInitializationPaths } from "./storage-initialization.ts";
import type { BaseObject, FrameworkConfig, ReadDocument, SourceDocument, SyncIssue } from "./types.ts";
import { ConfinedFilesystem, type ReadBufferOperation } from "./vault/confined-filesystem.ts";
import { VAULT_ADMISSION, type VaultAdmission } from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions } from "./vault/owner-binding.ts";
import { ATTEST_VAULT_WRITER } from "./vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "./vault/owner-storage.ts";
export { checksum } from "./vault/checksums.ts";
/**
 * Joins type and id with a colon; the type must not contain a colon or a TypeError is thrown.
 * The id is verbatim unless it contains a colon, quote, backslash, U+0000–U+001F control
 * character, or unpaired UTF-16 surrogate, in which case the id is JSON-encoded.
 * Escaping unpaired surrogates prevents SQLite's UTF-8 TEXT binding from replacing them.
 * A plain id has no quote, so a leading quote identifies JSON; split on the first colon.
 */
export declare const objectKey: (type: string, id: string) => string;
export interface ScanResult {
    readonly documents: readonly ReadDocument[];
    /** Conflicting copies retained for diagnostics; never include these in the unique document set. */
    readonly conflictedDocuments?: readonly ReadDocument[];
    readonly issues: readonly SyncIssue[];
    readonly complete: boolean;
    readonly scanned: number;
    /**
     * Keys whose identity a scan positively identified as conflicting. A confirmed
     * conflict is evidence of invalidity, unlike an object that was merely not observed.
     */
    readonly conflictedKeys: readonly string[];
}
export declare function getScannedObject(scan: ScanResult, type: string, id: string): ReadDocument;
/**
 * Mutation authority: a checksum proves the bytes of one file, not the
 * uniqueness of its ID. Update/delete therefore require a complete scan
 * with no positively conflicting copy, even when the target was observed.
 */
export declare function getScannedObjectForMutation(scan: ScanResult, type: string, id: string): ReadDocument;
export interface FileStoreOptions {
    readonly access?: "read-only" | "read-write";
    readonly readBuffer?: ReadBufferOperation;
    /** Shared fresh-read limit, including concurrent scans of different object types. */
    readonly scanReadConcurrency?: number;
    readonly [OWNER_BOUND_STORAGE]?: true;
    readonly [VAULT_ADMISSION]?: VaultAdmission;
}
/** Applies object identity rules to schema-independent vault documents. */
export declare class FileStore {
    #private;
    readonly registry: ObjectRegistry;
    readonly config: FrameworkConfig;
    readonly files: ConfinedFilesystem;
    private readonly vaults;
    private readonly frontmatterCache;
    private readonly readOnly;
    private coordination;
    private coordinationBinding;
    private storageValidation;
    constructor(registry: ObjectRegistry, config: FrameworkConfig, options?: FileStoreOptions);
    private legacySelection;
    private legacyProof;
    private get legacyLockPath();
    prepareLegacyCache(): Promise<string>;
    /** Before subsequent legacy SQL, verify the source boundary and the exact configured target family. */
    verifyLegacyCache(): Promise<void>;
    /** Hosts may admit all databases before opening their optional index; initialization reuses this metadata pass. */
    validateInitialization(): Promise<StorageInitializationPaths>;
    [ATTEST_VAULT_WRITER](request: VaultOwnerBindingOptions): Promise<() => void>;
    /** Admit the source descriptor and cache without resolving the legacy lock proposal. */
    [OWNER_BOUND_STORAGE](): Promise<string>;
    initialize(): Promise<void>;
    private vault;
    private source;
    readRaw(relative: string, signal?: AbortSignal): Promise<string>;
    parse(type: string, relative: string, raw: string): ReadDocument;
    serialize(type: string, value: unknown, body: string): {
        object: BaseObject;
        raw: string;
    };
    scan(types?: string | readonly string[], signal?: AbortSignal): Promise<ScanResult>;
    get(type: string, id: string, signal?: AbortSignal): Promise<ReadDocument>;
    /** Identity lookup for update/delete: requires complete, unconflicted evidence. */
    getForMutation(type: string, id: string, signal?: AbortSignal): Promise<ReadDocument>;
    create(type: string, value: unknown, body?: string, signal?: AbortSignal): Promise<SourceDocument>;
    update(type: string, id: string, value: unknown, body: string, expectedChecksum: string, signal?: AbortSignal): Promise<SourceDocument>;
    delete(type: string, id: string, expectedChecksum: string, signal?: AbortSignal): Promise<void>;
    withProcessLock<A>(work: () => Promise<A>, signal?: AbortSignal): Promise<A>;
    /** Native journal code cannot bypass the writer lock, even in legacy mode. */
    assertNativeMutationLock(): void;
    private requireScope;
    private runDirectWrite;
    private runOwnerWork;
    private assertWritable;
    close(): Promise<void>;
}

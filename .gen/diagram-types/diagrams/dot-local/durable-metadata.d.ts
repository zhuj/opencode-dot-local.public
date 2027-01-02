import { type BigIntStats } from "node:fs";
import { type ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { DomainError } from "../contracts.js";
export declare const metadataRecordInvalid: () => DomainError;
type TemporaryName = string | RegExp;
export interface PinnedDiagramRecord {
    readonly contents: string;
    readonly identity: BigIntStats;
    verify(temporary?: TemporaryName): Promise<void>;
    confirm(temporary?: TemporaryName): Promise<void>;
    remove(temporary?: TemporaryName): Promise<void>;
}
export interface DiagramMetadataDirectory {
    readonly directory: ConfinedDirectory;
    verify(): Promise<void>;
    withRecord<T>(name: string, maxBytes: number, work: (record: PinnedDiagramRecord | undefined) => Promise<T>): Promise<T>;
    confirmAbsent(name: string): Promise<void>;
}
/** The caller holds the protocol lease; this pins names from its admitted root to the record. */
export declare function withDiagramMetadata<T>(root: string, parts: readonly string[], work: (metadata: DiagramMetadataDirectory) => Promise<T>, options?: {
    readonly directory?: ConfinedDirectory;
    readonly verify?: () => Promise<void>;
    readonly verifyCleanup?: () => Promise<void>;
    readonly allowEffectiveGroupWrite?: boolean;
    /** The outer artifact parent is pinned for ancestry sync, not an authority directory. */
    readonly anchorOnlyParent?: boolean;
    readonly invalid?: () => Error;
    readonly tooLarge?: () => Error;
}): Promise<T>;
export {};

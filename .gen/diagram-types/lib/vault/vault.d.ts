import type { MarkdownCodec, ReadVaultElement, VaultElement } from "./codec.ts";
import type { ConfinedFilesystem, VaultIssue, WriteExpectation } from "./confined-filesystem.ts";
export type VaultDocument<Header> = ReadVaultElement<Header> & {
    readonly path: string;
};
export type ValidVaultDocument<Header> = VaultElement<Header> & {
    readonly path: string;
};
export interface VaultScan<Header> {
    readonly documents: readonly VaultDocument<Header>[];
    readonly issues: readonly VaultIssue[];
    readonly complete: boolean;
    readonly scanned: number;
}
export declare class Vault<Header> {
    readonly files: ConfinedFilesystem;
    readonly codec: MarkdownCodec<Header>;
    constructor(files: ConfinedFilesystem, codec: MarkdownCodec<Header>);
    get root(): string;
    parse(relative: string, raw: string): VaultDocument<Header>;
    read(relative: string, signal?: AbortSignal): Promise<VaultDocument<Header>>;
    write(relative: string, value: unknown, body: string, expectation: WriteExpectation, signal?: AbortSignal): Promise<ValidVaultDocument<Header>>;
    create(relative: string, value: unknown, body?: string, signal?: AbortSignal): Promise<ValidVaultDocument<Header>>;
    update(relative: string, value: unknown, body: string, expectedChecksum: string, signal?: AbortSignal): Promise<ValidVaultDocument<Header>>;
    delete(relative: string, expectedChecksum: string, signal?: AbortSignal): Promise<void>;
    scan(relative?: string, signal?: AbortSignal): Promise<VaultScan<Header>>;
}

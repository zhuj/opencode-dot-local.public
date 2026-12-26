import { type DocumentIssue, type JsonRecord } from "./read-data.ts";
export interface HeaderCodec<Header> {
    readonly decode: (value: unknown) => Header;
    readonly encode: (header: Header) => Readonly<Record<string, unknown>>;
}
export interface MarkdownCodecOptions {
    readonly maxFileBytes?: number;
    readonly maxAliasCount?: number;
    /** Fields whose trustworthy YAML Date scalars also have a JSON wire representation. */
    readonly recoverDateFields?: readonly string[];
    /** Share a bounded syntax cache across codecs; header decode/encode still run on every parse. */
    readonly frontmatterCache?: MarkdownFrontmatterCache | false;
}
/** Retains pure YAML conversion only, never a domain header or filesystem observation. */
export declare class MarkdownFrontmatterCache {
    private readonly values;
    constructor(maxEntries?: number, maxWeight?: number);
    get(policy: string, source: string): Record<string, unknown> | undefined;
    set(policy: string, source: string, value: Record<string, unknown>): void;
    clear(): void;
}
export interface VaultElement<Header> {
    readonly partial?: false;
    readonly header: Header;
    readonly body: string;
    readonly raw: string;
    readonly checksum: string;
    readonly json: Readonly<Record<string, unknown>>;
}
export interface PartialVaultElement {
    readonly partial: true;
    readonly header: null;
    readonly body: string;
    readonly raw: string;
    readonly checksum: string;
    readonly json: JsonRecord;
    readonly issues: readonly DocumentIssue[];
}
export type ReadVaultElement<Header> = VaultElement<Header> | PartialVaultElement;
export declare class MarkdownCodec<Header> {
    readonly header: HeaderCodec<Header>;
    readonly maxFileBytes: number;
    readonly maxAliasCount: number;
    private readonly recoverDateFields;
    private readonly frontmatterCache;
    private readonly cachePolicy;
    constructor(header: HeaderCodec<Header>, options?: MarkdownCodecOptions);
    parse(raw: string): ReadVaultElement<Header>;
    private decodeHeader;
    serialize(value: unknown, body?: string): VaultElement<Header>;
    private validateSize;
}

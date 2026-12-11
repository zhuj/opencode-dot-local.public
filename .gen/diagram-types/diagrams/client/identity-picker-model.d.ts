export interface IdentityChoice {
    /** The value written by the caller: canonical object ID, or an explicit occurrence ID. */
    id: string;
    label: string;
    type?: string;
    owner?: string;
    identity?: string;
    detail?: string;
}
export interface IdentityPage {
    items: IdentityChoice[];
    total: number;
    offset: number;
    limit: number;
}
export interface IdentityQuery {
    query: string;
    offset: number;
    limit: number;
    signal: AbortSignal;
}
export type IdentityProvider = (query: IdentityQuery) => Promise<IdentityPage>;
export declare function identityDescription(choice: IdentityChoice): string;
/** Local and remote pickers use the same bounded result contract. IDs are searchable. */
export declare function identityPage(choices: readonly IdentityChoice[], query: string, offset?: number, limit?: number): IdentityPage;
export declare function localIdentityProvider(choices: readonly IdentityChoice[]): IdentityProvider;

import type { SearchFieldFilter } from "../types.ts";
export declare function normalizeSearchFieldFilters(value: unknown): readonly SearchFieldFilter[];
export declare function matchesSearchFields(json: Readonly<Record<string, unknown>>, filters: readonly SearchFieldFilter[]): boolean;

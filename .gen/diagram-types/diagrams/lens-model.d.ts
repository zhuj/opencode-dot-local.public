import type { ModelDocument, ModelSnapshot, Profile, ViewProjection } from "./contracts.js";
export type LensValue = string | number | boolean | null;
export interface LensRow {
    id: string;
    kind: "node" | "edge";
    reference: string;
    label: string;
    type: string;
    owner: string;
    occurrenceIds: string[];
    values: Record<string, LensValue>;
    lane?: string;
    sources: string[];
}
export interface LensCell {
    sourceId: string;
    targetId: string;
    relationshipIds: string[];
    state: "present" | "no-recorded-match" | "unknown";
}
export interface LensResult {
    version: 1;
    revision: number;
    checksum: string;
    mode: string;
    columns: string[];
    rows: LensRow[];
    links: {
        id: string;
        sourceId: string;
        targetId: string;
        label: string;
        type: string;
    }[];
    coverage: "complete" | "unknown";
    diagnostics: string[];
    summary: Record<string, LensValue>;
}
export interface LensOptions {
    mode?: string;
    details?: ReadonlyMap<string, Record<string, unknown>>;
    baseline?: ModelDocument;
}
export interface LensFilter {
    text?: string;
    owner?: string;
    state?: string;
    predicate?: string;
    reviewState?: string;
    kind?: "node" | "edge";
}
/** A complete scoped read model. Presentation filtering is deliberately a separate operation. */
export declare function buildLensModel(snapshot: ModelSnapshot, profile: Profile, view: ViewProjection, options?: LensOptions): LensResult;
/** Output filters cannot alter the calculation/coverage denominator. */
export declare function filterLensRows(model: LensResult, filter: LensFilter): LensRow[];
export declare function lensMatrix(model: LensResult, rows: readonly LensRow[], columns: readonly LensRow[], predicate?: string): LensCell[];

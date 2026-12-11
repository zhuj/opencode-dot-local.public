export interface RepairOptions {
    readonly enabled?: boolean;
    readonly syntax?: boolean;
    readonly fuzzyKeys?: boolean;
    readonly coerceTypes?: boolean;
    readonly inferWrappers?: boolean;
    /** Delimiter splitting is opt-in because commas and whitespace can belong to an identifier. */
    readonly splitArrays?: boolean;
    readonly minConfidence?: number;
    readonly maxKeyDistance?: number;
    readonly maxInputBytes?: number;
    readonly maxDepth?: number;
    readonly maxNodes?: number;
    readonly maxRepairs?: number;
}
export declare const DEFAULT_REPAIR_OPTIONS: Readonly<Required<RepairOptions>>;
export interface RepairError {
    readonly path: string;
    readonly code: string;
    readonly message: string;
}
export interface RepairNotice {
    /** JSON Pointer to the canonical destination. */
    readonly path: string;
    /** JSON Pointer to the supplied source, when a field moved or changed spelling. */
    readonly from?: string;
    readonly category: "key-rename" | "structural-repair" | "type-coercion" | "wrapper-inferred" | "array-split" | "syntax-repair";
    readonly message: string;
    /** Matching heuristic, not a statistical probability that the model intended this change. */
    readonly confidence: number;
}
/** A candidate is usable only after the original Effect codec also validates it. */
export interface RepairResult {
    readonly value: unknown;
    readonly success: boolean;
    readonly errors: readonly RepairError[];
    readonly repairs: readonly RepairNotice[];
}
export type ParseResult<T> = {
    readonly success: true;
    readonly data: T;
    readonly errors: readonly [];
    readonly repairs: readonly RepairNotice[];
} | {
    readonly success: false;
    readonly data: null;
    readonly errors: readonly RepairError[];
    readonly repairs: readonly RepairNotice[];
};
export declare function resolveRepairOptions(options?: RepairOptions): Required<RepairOptions>;
export declare function pointer(path: readonly (string | number)[]): string;

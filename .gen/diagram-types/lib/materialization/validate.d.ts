import { ObjectRegistry } from "../registry.ts";
import type { ReadDocument } from "../types.ts";
import type { ValidationOptions, ValidationResult } from "./types.ts";
export interface ValidationSnapshot {
    readonly result: ValidationResult;
    readonly documents: readonly ReadDocument[];
    readonly registry: ObjectRegistry | null;
    readonly projectRoot: string;
    readonly vaultRoot: string;
    readonly sourceDirectories: readonly string[];
    readonly sourceFiles: readonly string[];
}
export declare function validationResult(data: Omit<ValidationResult, "valid" | "counts">, scanned: number): ValidationResult;
export declare function validationSnapshot(options: ValidationOptions): Promise<ValidationSnapshot>;
/** Exhaustive source-backed validation with no framework, database, cache, or vault writes. */
export declare function validateObjects(options: ValidationOptions): Promise<ValidationResult>;

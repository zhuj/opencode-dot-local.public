import type { MaterializationOptions, MaterializationResult } from "./types.ts";
export type { Diagnostic, MaterializationManifest, MaterializationOptions, MaterializationResult, OutputDrift, PartialObject, ValidationOptions, ValidationResult, } from "./types.ts";
export { validateObjects } from "./validate.ts";
/** Deterministic data-only TypeScript generation. Check mode performs no writes. */
export declare function materializeObjects(options: MaterializationOptions): Promise<MaterializationResult>;

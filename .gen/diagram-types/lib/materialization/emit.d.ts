import type { ObjectRegistry } from "../registry.ts";
import type { MaterializationManifest, ValidationResult } from "./types.ts";
export interface ExpectedOutput {
    readonly files: ReadonlyMap<string, string>;
    readonly manifest: MaterializationManifest;
}
export declare function expectedOutput(result: ValidationResult, registry: ObjectRegistry, modelImport: string): ExpectedOutput;

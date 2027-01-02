import type { ExpectedOutput } from "./emit.ts";
import type { Diagnostic, MaterializationOptions, OutputDrift } from "./types.ts";
import type { ValidationSnapshot } from "./validate.ts";
export interface OutputPlan {
    readonly root: string;
    readonly drift: readonly OutputDrift[];
    readonly diagnostics: readonly Diagnostic[];
    readonly observed: ReadonlyMap<string, string | null>;
}
export interface InspectionDirectoryReader {
    read(): Promise<Buffer | {
        readonly name: string | Buffer;
    } | null>;
}
export declare function inspectDirectoryEntries(directory: InspectionDirectoryReader, maximum: number, signal: AbortSignal | undefined, visit: (name: string) => Promise<boolean>): Promise<"complete" | "limited" | "invalid-name">;
export declare function outputPlan(snapshot: ValidationSnapshot, expected: ExpectedOutput, options: MaterializationOptions): Promise<OutputPlan>;

import { type RepairShape } from "./schema-adapter.ts";
import { type RepairError, type RepairNotice, type RepairOptions } from "./types.ts";
type ObjectShape = Extract<RepairShape, {
    kind: "object";
}>;
type Path = readonly (string | number)[];
export interface RepairContext {
    readonly options: Required<RepairOptions>;
    readonly errors: RepairError[];
    readonly repairs: RepairNotice[];
    steps: number;
}
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export declare function notice(context: RepairContext, repair: RepairNotice): void;
export declare function problem(context: RepairContext, path: string, code: string, message: string): void;
export declare function spend(context: RepairContext, path: Path, count?: number): boolean;
/** Assignments merge disjoint fragments, but no supplied value may win by input order. */
export declare function repairObject(value: Record<string, unknown>, schema: ObjectShape, base: Path, context: RepairContext, normalize: (value: unknown, shape: RepairShape, path: Path) => unknown): Record<string, unknown>;
export {};

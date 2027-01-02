import { type RepairError, type RepairOptions } from "./types.ts";
export declare function isUnsafeKey(key: string): boolean;
/** Wire data has no getters, class instances, cycles, or inherited application properties. */
export declare function inspectInput(input: unknown, options?: RepairOptions): RepairError[];

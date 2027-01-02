import type { ExpectedOutput } from "./emit.ts";
import { type OutputPlan } from "./output.ts";
import type { MaterializationOptions } from "./types.ts";
import type { ValidationSnapshot } from "./validate.ts";
export declare function publish(snapshot: ValidationSnapshot, expected: ExpectedOutput, plan: OutputPlan, options: MaterializationOptions): Promise<void>;

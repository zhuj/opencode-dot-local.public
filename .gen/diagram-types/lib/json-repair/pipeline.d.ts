import { type JsonSchema, Schema } from "effect";
import { type ParseResult, type RepairOptions, type RepairResult } from "./types.ts";
export declare function createInputRepairer(document: JsonSchema.Document<"draft-2020-12">, options?: RepairOptions): (input: unknown) => RepairResult;
export declare function repairInput(input: unknown, document: JsonSchema.Document<"draft-2020-12">, options?: RepairOptions): RepairResult;
/** The async result supports Effect codecs with asynchronous checks or transformations. */
export declare function parseJson<S extends Schema.ConstraintDecoder<unknown>>(input: string | object, schema: S, options?: RepairOptions): Promise<ParseResult<S["Type"]>>;

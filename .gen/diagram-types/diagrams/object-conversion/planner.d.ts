import { type ModelDocument, type Profile } from "../contracts.js";
import type { ObjectConversionPlan, ObjectConversionRequest } from "./contracts.js";
/** Pure conversion preview. The reviewed writer owns checksum/profile guards and commits the exact result atomically. */
export declare function planObjectConversion(document: ModelDocument, profile: Profile, input: ObjectConversionRequest): ObjectConversionPlan;

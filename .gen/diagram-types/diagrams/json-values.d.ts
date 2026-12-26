import type { JsonValue } from "./contracts.js";
/** Copy JSON data without dropping ordinary keys such as __proto__ or constructor. */
export declare function cloneJsonValue(value: unknown): JsonValue;
export declare function assertJsonValue(value: unknown): asserts value is JsonValue;

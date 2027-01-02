import type { JsonObject, JsonValue } from "../model/index.ts";
export declare const digest: (bytes: string | Uint8Array) => string;
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
export declare function jsonValue(value: unknown): JsonValue;
export declare function jsonObject(value: unknown): JsonObject;
export declare const stableJson: (value: unknown) => string;
/** JSON strings cannot become TypeScript expressions, even with Unicode line separators. */
export declare function literal(value: unknown): string;
export declare const atPath: (value: unknown, field: string) => unknown;

import { type JsonValue } from "./contracts.js";
export type QueryDataFormat = "json" | "yaml";
/** JSON and YAML are input/output syntaxes for the same finite JSON values. */
export declare function parseQueryData(text: string, format: QueryDataFormat): JsonValue;
export declare function stringifyQueryData(value: unknown, format: QueryDataFormat): string;

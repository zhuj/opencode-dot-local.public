import type { PropertySpec } from "../../base/notation.ts";
export declare const string: (label: string) => PropertySpec;
export declare const number: (label: string) => PropertySpec;
export declare const boolean: (label: string) => PropertySpec;
export declare const select: (label: string, options: string[], initial?: string) => PropertySpec;

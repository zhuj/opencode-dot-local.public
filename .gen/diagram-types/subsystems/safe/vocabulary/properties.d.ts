import type { PropertySpec } from "../../base/notation.ts";
export declare const safeText: (label: string, description: string) => PropertySpec;
export declare const safeNumber: (label: string, description: string) => PropertySpec;
export declare const safeSelect: (label: string, options: string[], description: string) => PropertySpec;

import type { PrefillParameter } from "./contracts.js";
export declare const limits: readonly PrefillParameter[];
export declare const depth: Extract<PrefillParameter, {
    kind: "integer";
}>;
export declare function anchor(id: string, label: string, nodeTypes: readonly string[], systemId: string): Extract<PrefillParameter, {
    kind: "node";
}>;
export declare function toggle(id: string, label: string, description: string, defaultValue?: boolean): Extract<PrefillParameter, {
    kind: "boolean";
}>;

import type { JsonSchema } from "effect";
export type JsonPrimitive = string | number | boolean | null;
export interface RepairProperty {
    readonly shape: RepairShape;
    readonly optional: boolean;
}
export type RepairShape = {
    readonly kind: "opaque";
} | {
    readonly kind: "never";
} | {
    readonly kind: "scalar";
    readonly type: "string" | "number" | "integer" | "boolean" | "null";
} | {
    readonly kind: "literal";
    readonly values: readonly JsonPrimitive[];
} | {
    readonly kind: "array";
    readonly items: RepairShape;
} | {
    readonly kind: "object";
    readonly properties: Readonly<Record<string, RepairProperty>>;
    readonly additionalProperties: boolean;
} | {
    readonly kind: "union";
    readonly variants: readonly RepairShape[];
} | {
    readonly kind: "ref";
    readonly target: RepairShape;
};
/** Repair hints describe encoded JSON; the original Effect codec remains the validator. */
export declare function jsonSchemaToRepairShape(document: JsonSchema.Document<"draft-2020-12">): RepairShape;
/** A ref-only cycle has no usable repair information and must remain opaque. */
export declare function resolveRepairShape(shape: RepairShape): Exclude<RepairShape, {
    kind: "ref";
}>;

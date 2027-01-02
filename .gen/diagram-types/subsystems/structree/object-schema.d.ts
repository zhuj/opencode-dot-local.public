/** A named slot describes a field in the owner's schema; it never stores another value. */
export interface StructreeSlot {
    readonly name: string;
    readonly path: readonly string[];
    readonly required: boolean;
    readonly kind: "attribute" | "relation";
    readonly schema: Readonly<Record<string, unknown>>;
    readonly target?: Readonly<Record<string, unknown>>;
}
/** Both subsystem and generic forms use exactly the same closed schema and named paths. */
export declare function structreeObjectSchema(type: string, source: Record<string, unknown>): Record<string, unknown>;

/** JSON wire values deliberately exclude Date and executable values. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | JsonObject;
export interface JsonObject {
    readonly [key: string]: JsonValue;
}
export interface ObjectRef<Type extends string = string, Id extends string = string> {
    readonly type: Type;
    readonly id: Id;
}
/** Every relation kind, in the order relation surfaces list them. Canonical source for `RelationKind`. */
export declare const RELATION_KIND_ORDER: readonly ["depends", "uses", "justifies", "contains", "owns", "relates"];
export type RelationKind = (typeof RELATION_KIND_ORDER)[number];
export interface SourceProvenance {
    readonly root: "vault";
    readonly path: string;
    readonly checksum: string;
}
export interface FileBinding {
    readonly root: "project";
    readonly path: string;
    readonly role: "implementation" | "test" | "documentation";
    readonly symbol?: string;
}
export interface SemanticReference {
    readonly field: string;
    readonly kind: RelationKind;
    readonly target: ObjectRef;
}
export interface MaterializedObject<Type extends string = string, Id extends string = string> extends ObjectRef<Type, Id> {
    readonly header: JsonObject;
    readonly body: string;
    readonly source: SourceProvenance;
    readonly references: readonly SemanticReference[];
    readonly fileBindings: readonly FileBinding[];
}
export interface ResolvedReference extends SemanticReference {
    readonly source: ObjectRef;
}
export interface ObjectGraph<Object extends MaterializedObject = MaterializedObject> {
    readonly objects: readonly Object[];
    resolve(ref: ObjectRef): Object | undefined;
    outgoing(ref: ObjectRef): readonly SemanticReference[];
    incoming(ref: ObjectRef): readonly ResolvedReference[];
}
/** Tuple encoding keeps identity unambiguous even when names contain punctuation. */
export declare const referenceKey: (ref: ObjectRef) => string;
/** References remain data; cycles never require eager cross-module object imports. */
export declare function createObjectGraph<const Object extends MaterializedObject>(objects: readonly Object[]): ObjectGraph<Object>;

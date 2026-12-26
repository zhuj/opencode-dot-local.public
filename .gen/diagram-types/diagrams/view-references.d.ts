import { z } from "zod";
import { type Diagnostic, type Entity, type ModelDocument, type Profile } from "./contracts.js";
/** A view is identified by its owning model and local view ID, never its mutable name. */
export interface ViewReferenceAddress {
    modelId: string;
    viewId: string;
}
export declare const viewReferenceAddressSchema: z.ZodObject<{
    modelId: z.ZodString;
    viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
}, z.core.$strict>;
/** Missing modelId is accepted only as the historic containing-model shorthand. */
export declare const viewReferencePropertiesSchema: z.ZodObject<{
    viewId: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"@all">]>;
    modelId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const isCanonicalViewReferenceId: (id: string) => boolean;
/** Same bounded deterministic identity in the source adapter, server, and browser. */
export declare function viewReferenceId(modelId: string, viewId: string): string;
export declare function viewReferenceAddress(entity: Pick<Entity, "properties">, ownerModelId: string): ViewReferenceAddress | undefined;
/** Prefer the canonical pointer while keeping already-authored legacy reference IDs usable. */
export declare function existingViewReference(document: ModelDocument, profile: Profile, address: ViewReferenceAddress): Entity | undefined;
/** Palette and direct placement share one reference identity, including compatible legacy pointers. */
export declare function prepareViewReference(document: ModelDocument, profile: Profile, properties: Entity["properties"]): {
    id: string;
    address: ViewReferenceAddress;
    existing?: Entity;
};
/** Cross-model resolution is supplied by the host; this helper never reads a filesystem or copies a view. */
export declare function viewReferenceDiagnostics(document: ModelDocument, profile: Profile, targets: ReadonlyMap<string, Pick<ModelDocument, "id" | "views">>): Diagnostic[];

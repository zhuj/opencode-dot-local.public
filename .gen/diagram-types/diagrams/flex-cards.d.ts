import { z } from "zod";
import type { Diagnostic, Entity, FlexCard, FlexCardType, ModelDocument, ObjectMetadata, Profile } from "./contracts.js";
export declare const FLEX_CARD_SCHEMA_DRAFT = "http://json-schema.org/draft-07/schema#";
export declare const MAX_FLEX_CARD_TYPES = 128;
export declare const MAX_FLEX_CARDS = 64;
export declare const MAX_FLEX_SCHEMA_BYTES = 65536;
export declare const MAX_FLEX_BYTES = 262144;
export declare const flexCardTypeNameSchema: z.ZodString;
export declare const flexCardSchema: z.ZodObject<{
    type: z.ZodString;
    schemaVersion: z.ZodOptional<z.ZodNumber>;
    card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
}, z.core.$strict>;
export declare const flexCardsSchema: z.ZodArray<z.ZodObject<{
    type: z.ZodString;
    schemaVersion: z.ZodOptional<z.ZodNumber>;
    card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>;
    updatedAt: z.ZodOptional<z.ZodISODateTime>;
}, z.core.$strict>>;
export declare const flexCardTypeSchema: z.ZodObject<{
    name: z.ZodOptional<z.ZodString>;
    version: z.ZodOptional<z.ZodNumber>;
    nodeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
    edgeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
    schema: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>;
}, z.core.$strict>;
export declare const flexCardTypesSchema: z.ZodPipe<z.ZodUnknown, z.ZodTransform<Record<string, FlexCardType>, unknown>>;
export declare function flexCardAllowed(definition: FlexCardType, kind: "node" | "edge", type: string): boolean;
export declare function validateFlexCard(card: FlexCard, definition: FlexCardType): string[];
/** Source edits validate only new/changed cards; unrelated edits and removals retain foreign cards. */
export declare function changedNativeFlexCardDiagnostics(before: Pick<Entity, "id" | "type" | "flex"> | undefined, after: Pick<Entity, "id" | "type" | "flex">, definitions?: Record<string, FlexCardType>, kind?: "node" | "edge"): Diagnostic[];
/** Explicit registry edits must validate affected cards, including native cards visible here. */
export declare function changedFlexCardTypeDiagnostics(before: ModelDocument, after: ModelDocument): Diagnostic[];
export declare function flexCardDiagnostics(document: ModelDocument, profile: Profile): Diagnostic[];

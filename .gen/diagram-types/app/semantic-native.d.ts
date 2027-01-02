import type { ObjectDefinition } from "../lib/types.ts";
import type { NativeSemanticDefinition } from "./semantic-catalog.ts";
/** Deliberately excludes opaque metadata, workflow claims/tokens and free-form bodies. */
export declare const SEMANTIC_NATIVE_FIELDS: readonly ["name", "title", "state", "status", "verdict", "category", "confidence", "reviewAfter", "kind", "outcome", "nextAction"];
export declare function nativeSemanticDefinitions(definitions: readonly ObjectDefinition[]): NativeSemanticDefinition[];

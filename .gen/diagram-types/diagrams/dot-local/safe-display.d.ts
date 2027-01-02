import type { NativeSourceDefinition, NativeSourceRelation } from "../../app/source-catalog.ts";
import type { Properties } from "../contracts.js";
/** Presentation hints describe fully decoded records without changing their identity or lifecycle. */
export declare function nativeDisplayProperties(definition: NativeSourceDefinition, decoded: unknown): Properties;
/** `safeModeledDirection` describes the display convention, never a reversal of the stored edge. */
export declare function nativeRelationDisplay(source: NativeSourceDefinition, relation: NativeSourceRelation, target: NativeSourceDefinition | undefined): Properties;

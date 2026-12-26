import type { SemanticProjection } from "../subsystems/semantics/read-contracts.ts";
import type { Entity, ModelDocument, Profile } from "./contracts.js";
export declare function semanticEntityReference(entity: Entity, profile: Profile, document?: ModelDocument): string;
/** Bounded pure read projection usable by the UI and MCP. It never mutates the model. */
export declare function projectModelStatements(document: ModelDocument, profile: Profile, maximum?: number): SemanticProjection;

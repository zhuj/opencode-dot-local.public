import type { Entity, ModelDocument, NodeType, Profile, ViewLayoutSettings } from "../contracts.js";
/** Batch switches are shared by the UI and endpoint; a menu never advertises an unloaded provider. */
export declare const EMBEDDED_CONTENT_BATCHES: readonly string[];
export declare const NATIVE_EMBEDDED_TYPES: readonly ["memory", "work_item", "task_queue", "project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "experiment", "experiment_run", "unit_test", "scenario_test", "acceptance_test", "safe_objective", "safe_observation", "safe_risk", "safe_pi", "safe_iteration", "safe_assignment", "safe_capability", "safe_team", "safe_art", "safe_value_stream", "safe_portfolio"];
export declare const MODELED_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>>;
export interface EmbeddedContentDescriptor {
    system: string;
    kind: string;
    source?: {
        type: string;
        id: string;
        checksum: string;
        partial: boolean;
    };
}
export declare function isStructreeMarkdownSource(content: EmbeddedContentDescriptor | undefined): boolean;
/** A saved view can force native Structree embeds on or off without changing node hints. */
export declare function structreeMarkdownOverride(content: EmbeddedContentDescriptor | undefined, setting: ViewLayoutSettings["structreeMarkdown"]): "card" | "embed" | undefined;
/** Use original semantic type identity; display lenses cannot change source ownership. */
export declare function embeddedContentDescriptor(entity: Pick<Entity, "properties"> | undefined, type: NodeType | undefined, fallbackSystemId?: string): EmbeddedContentDescriptor | undefined;
/** Geometry-independent dependency version: edits to any canonical member or link invalidate joined previews. */
export declare function embeddedContentRevision(document: ModelDocument): string;
export declare function embeddedContext(document: ModelDocument, profile: Profile, entityId: string): {
    entity: Entity;
    type: NodeType;
    descriptor: EmbeddedContentDescriptor;
} | undefined;

import type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
import type { ObjectDefinition } from "../../lib/types.ts";
import type { Diagnostic, Entity, Profile, Relationship } from "../contracts.js";
/**
 * Project authored generic links from the same native source used by graph tools.
 * The relationship is a derived edge, never a second editable source record.
 * Its identity includes the semantic verb and target instance, not its array index.
 */
export declare function projectKnowledgeRelations(input: {
    readonly graph: SourceGraphSnapshot;
    readonly definitions: readonly ObjectDefinition[];
    readonly profile: Profile;
    readonly entities: Readonly<Record<string, Entity>>;
}): {
    relationships: Relationship[];
    issues: Diagnostic[];
};

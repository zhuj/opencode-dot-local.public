import type { SourceGraphSnapshot } from "../../lib/source-graph.ts";
import type { Diagnostic, Entity, Profile, Relationship } from "../contracts.js";
/** Read projection of native slots, never an independently writable implementation edge. */
export declare function projectWorkRelations(input: {
    graph: SourceGraphSnapshot;
    modelId: string;
    profile: Profile;
    entities: Record<string, Entity>;
    relationships: Record<string, Relationship>;
}): {
    entities: Entity[];
    relationships: Relationship[];
    issues: Diagnostic[];
};

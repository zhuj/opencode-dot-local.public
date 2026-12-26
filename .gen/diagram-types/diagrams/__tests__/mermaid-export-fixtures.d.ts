import type { Entity, ModelSnapshot, Profile, Relationship } from "../contracts.js";
export declare const entity: (id: string, type: string, properties?: Entity["properties"], label?: string) => Entity;
export declare const relation: (id: string, type: string, sourceId: string, targetId: string, properties?: Relationship["properties"], label?: string) => Relationship;
export declare function fixture(nodes: Entity[], edges?: Relationship[], id?: string): {
    snapshot: ModelSnapshot;
    profile: Profile;
};
export declare function mermaidFixtures(): {
    flowchart: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    sequence: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    class: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    er: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    gantt: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    mindmap: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    kanban: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    "use-case": {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
    swimlane: {
        snapshot: ModelSnapshot;
        profile: Profile;
    };
};
export declare function sequenceFragmentFixture(): {
    snapshot: ModelSnapshot;
    profile: Profile;
};

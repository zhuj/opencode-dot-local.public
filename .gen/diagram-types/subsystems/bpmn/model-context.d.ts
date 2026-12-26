import type { NotationNode, Properties, SystemPin } from "../base/notation.ts";
import { type BpmnReferenceField } from "./vocabulary.ts";
export interface Entity {
    readonly id: string;
    readonly type: string;
    readonly properties: Readonly<Properties>;
}
interface Relationship extends Entity {
    readonly sourceId: string;
    readonly targetId: string;
}
export interface ModelDocument {
    readonly entities: Readonly<Record<string, Entity>>;
    readonly relationships: Readonly<Record<string, Relationship>>;
}
interface TypeIdentity {
    readonly id: string;
    readonly systemId?: string;
    readonly localTypeId?: string;
}
export interface Profile extends SystemPin {
    readonly systems?: readonly SystemPin[];
    readonly nodeTypes: readonly (TypeIdentity & Pick<NotationNode, "properties">)[];
    readonly edgeTypes: readonly TypeIdentity[];
}
export interface Diagnostic {
    code: string;
    message: string;
    severity: "error" | "warning";
    elementIds: string[];
}
interface Scope {
    processId?: string | undefined;
    participantId?: string | undefined;
}
export declare function issue(code: string, message: string, ...elementIds: string[]): Diagnostic;
export declare function differs(left: string | undefined, right: string | undefined): boolean;
export declare function createContext(document: ModelDocument, profile: Profile, report?: (diagnostic: Diagnostic) => void): {
    entity: (id: string) => Entity | undefined;
    entities: Map<string, Entity>;
    edgeTypes: Map<string, string>;
    kind: (entity: Entity) => string;
    eventKind: (entity: Entity) => string;
    taskKind: (entity: Entity) => string;
    property: (entity: Entity, field: string) => import("../base/notation.ts").Scalar | undefined;
    reference: (item: Entity, field: BpmnReferenceField, ownerKind: string, label: string) => string | undefined;
    references: Map<string, Partial<Record<"activityId" | "calledProcessId" | "laneId" | "messageId" | "participantId" | "processId", string>>>;
    attachedActivities: Set<string>;
    scopes: Map<string, Scope>;
    ambiguousParticipants: Set<string>;
    parentProcess: (id: string) => string | undefined;
    topLevelProcess: (id: string) => {
        root?: string | undefined;
        participantId?: string | undefined;
    } | undefined;
    dataInScope: (data: Entity, consumer: Entity) => boolean;
    relationships: {
        relationship: Relationship;
        kind: string;
        source: Entity;
        target: Entity;
    }[];
    outgoing: (id: string, edgeKind: string) => Relationship[];
    incoming: (id: string, edgeKind: string) => Relationship[];
};
export {};

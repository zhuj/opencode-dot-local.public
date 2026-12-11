import type { DocumentationLink, PropertySpec } from "../base/notation.ts";
export declare const BPMN_SYSTEM_ID = "bpmn";
export declare const processDocs: DocumentationLink[];
export declare const poolDocs: DocumentationLink[];
export declare const dataDocs: DocumentationLink[];
export declare const bpmnActivityIds: string[];
declare const referenceTargets: {
    processId: string[];
    participantId: string[];
    laneId: string[];
    activityId: string[];
    calledProcessId: string[];
    messageId: string[];
};
export type BpmnReferenceField = keyof typeof referenceTargets;
export declare const bpmnReferenceFields: BpmnReferenceField[];
/** Local BPMN entity types eligible for a reference field in the inspector or model. */
export declare function bpmnReferenceTargetTypes(key: string, ownerType: string): readonly string[] | undefined;
export declare const flowNodes: string[];
export declare const dataNodes: string[];
export declare const bpmnVocabulary: {
    id: string;
    version: string;
    label: string;
    description: string;
    nodeTypes: [{
        readonly id: "process";
        readonly label: "Process";
        readonly documentation: DocumentationLink[];
        readonly description: "A named process scope for activities, events, gateways and their sequence flows.";
        readonly properties: {
            readonly purpose: PropertySpec;
        };
    }, {
        readonly id: "participant";
        readonly label: "Participant / Pool";
        readonly documentation: DocumentationLink[];
        readonly description: "A business entity or role in a collaboration. The pool can show its own process or represent an external participant.";
        readonly properties: {
            readonly processId: PropertySpec;
        };
    }, {
        readonly id: "lane";
        readonly label: "Lane";
        readonly documentation: DocumentationLink[];
        readonly description: "A partition of a process used to group flow elements by responsibility or another category.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly responsibility: PropertySpec;
        };
    }, {
        readonly id: "start-event";
        readonly label: "Start Event";
        readonly documentation: DocumentationLink[];
        readonly description: "Starts a process path. A named trigger can identify the event that starts it.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly messageId: PropertySpec;
            readonly eventKind: PropertySpec;
        };
    }, {
        readonly id: "intermediate-catch-event";
        readonly label: "Intermediate Catch Event";
        readonly documentation: DocumentationLink[];
        readonly description: "Waits for an event before the flow continues, such as a received message or an elapsed timer.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly messageId: PropertySpec;
            readonly eventKind: PropertySpec;
        };
    }, {
        readonly id: "intermediate-throw-event";
        readonly label: "Intermediate Throw Event";
        readonly documentation: DocumentationLink[];
        readonly description: "Produces an event while a process path is running. An untyped throw can mark a point of interest.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly messageId: PropertySpec;
            readonly eventKind: PropertySpec;
        };
    }, {
        readonly id: "boundary-event";
        readonly label: "Boundary Event";
        readonly documentation: DocumentationLink[];
        readonly description: "Catches a trigger while an attached activity is running and can start an exception or additional path.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly messageId: PropertySpec;
            readonly eventKind: PropertySpec;
            readonly activityId: PropertySpec;
            readonly interrupting: {
                readonly type: "string" | "number" | "boolean" | "enum";
                readonly label: string;
                readonly description?: string;
                readonly documentation?: DocumentationLink[];
                readonly required?: boolean;
                readonly options?: string[];
                readonly minimum?: number;
                readonly maximum?: number;
                readonly integer?: boolean;
                readonly minLength?: number;
                readonly maxLength?: number;
                readonly format?: "date" | "date-time" | "uri" | "object-reference";
                readonly unit?: string;
                readonly default: true;
            };
        };
    }, {
        readonly id: "end-event";
        readonly label: "End Event";
        readonly documentation: DocumentationLink[];
        readonly description: "Ends a process path. An optional result describes what the event produces or how it ends the scope.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly messageId: PropertySpec;
            readonly eventKind: PropertySpec;
        };
    }, {
        readonly id: "task";
        readonly label: "Task";
        readonly documentation: DocumentationLink[];
        readonly description: "An activity represented as one step at this level of process detail.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly loopKind: PropertySpec;
            readonly taskKind: PropertySpec;
        };
    }, {
        readonly id: "sub-process";
        readonly label: "Sub-Process";
        readonly documentation: DocumentationLink[];
        readonly description: "An activity whose internal flow has its own scope within the enclosing process.";
        readonly properties: {
            processId: PropertySpec;
            participantId: PropertySpec;
            laneId: PropertySpec;
            loopKind: PropertySpec;
        };
    }, {
        readonly id: "call-activity";
        readonly label: "Call Activity";
        readonly documentation: DocumentationLink[];
        readonly description: "An activity that invokes reusable work. Use the called process field to point to a reusable Process in the model.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly loopKind: PropertySpec;
            readonly calledProcessId: PropertySpec;
        };
    }, {
        readonly id: "exclusive-gateway";
        readonly label: "Exclusive Gateway";
        readonly documentation: DocumentationLink[];
        readonly description: "Chooses one outgoing path or merges alternate incoming paths without synchronization.";
        readonly properties: {
            processId: PropertySpec;
            participantId: PropertySpec;
            laneId: PropertySpec;
        };
    }, {
        readonly id: "inclusive-gateway";
        readonly label: "Inclusive Gateway";
        readonly documentation: DocumentationLink[];
        readonly description: "Takes each eligible outgoing path or joins the incoming paths that were activated.";
        readonly properties: {
            processId: PropertySpec;
            participantId: PropertySpec;
            laneId: PropertySpec;
        };
    }, {
        readonly id: "parallel-gateway";
        readonly label: "Parallel Gateway";
        readonly documentation: DocumentationLink[];
        readonly description: "Starts all outgoing paths or waits for each incoming path before continuing.";
        readonly properties: {
            processId: PropertySpec;
            participantId: PropertySpec;
            laneId: PropertySpec;
        };
    }, {
        readonly id: "event-based-gateway";
        readonly label: "Event-Based Gateway";
        readonly documentation: DocumentationLink[];
        readonly description: "Waits on alternative events or Receive Tasks and continues on the path whose trigger occurs first.";
        readonly properties: {
            processId: PropertySpec;
            participantId: PropertySpec;
            laneId: PropertySpec;
        };
    }, {
        readonly id: "complex-gateway";
        readonly label: "Complex Gateway";
        readonly documentation: DocumentationLink[];
        readonly description: "Routes or synchronizes paths using a specified activation condition.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly laneId: PropertySpec;
            readonly activationCondition: PropertySpec;
        };
    }, {
        readonly id: "data-object";
        readonly label: "Data Object";
        readonly documentation: DocumentationLink[];
        readonly description: "Information available within a process, such as an order or approval record.";
        readonly properties: {
            readonly processId: PropertySpec;
            readonly participantId: PropertySpec;
            readonly state: PropertySpec;
            readonly collection: PropertySpec;
        };
    }, {
        readonly id: "data-store";
        readonly label: "Data Store";
        readonly documentation: DocumentationLink[];
        readonly description: "Information storage that can persist beyond the life of a process instance.";
        readonly properties: {
            readonly reference: PropertySpec;
        };
    }, {
        readonly id: "message";
        readonly label: "Message";
        readonly documentation: DocumentationLink[];
        readonly description: "The contents of a communication between participants. Use its ID on a Message Flow or Message Event.";
        readonly properties: {
            readonly payload: PropertySpec;
        };
    }, {
        readonly id: "text-annotation";
        readonly label: "Text Annotation";
        readonly documentation: DocumentationLink[];
        readonly description: "A note for readers of the model that can be attached to another element by an Association.";
        readonly properties: {
            readonly text: PropertySpec;
        };
    }, {
        readonly id: "group";
        readonly label: "Group";
        readonly documentation: DocumentationLink[];
        readonly description: "A visual grouping of related elements for reading or analysis.";
        readonly properties: {
            readonly category: PropertySpec;
        };
    }];
    edgeTypes: [{
        readonly id: "sequence-flow";
        readonly label: "Sequence Flow";
        readonly allowSelf: true;
        readonly allowParallel: true;
        readonly description: "Directs the order of flow between activities, events and gateways in a single process scope.";
        readonly documentation: DocumentationLink[];
        readonly sources: string[];
        readonly targets: string[];
        readonly connections: {
            source: string;
            target: string;
        }[];
        readonly properties: {
            readonly condition: PropertySpec;
            readonly defaultFlow: {
                readonly type: "string" | "number" | "boolean" | "enum";
                readonly label: string;
                readonly description?: string;
                readonly documentation?: DocumentationLink[];
                readonly required?: boolean;
                readonly options?: string[];
                readonly minimum?: number;
                readonly maximum?: number;
                readonly integer?: boolean;
                readonly minLength?: number;
                readonly maxLength?: number;
                readonly format?: "date" | "date-time" | "uri" | "object-reference";
                readonly unit?: string;
                readonly default: false;
            };
        };
    }, {
        readonly id: "message-flow";
        readonly label: "Message Flow";
        readonly allowParallel: true;
        readonly description: "Shows communication from a sending activity, event or pool to a receiver in another participant.";
        readonly documentation: DocumentationLink[];
        readonly sources: ["participant", ...string[], "intermediate-throw-event", "end-event"];
        readonly targets: ["participant", ...string[], "start-event", "intermediate-catch-event", "boundary-event"];
        readonly properties: {
            readonly messageId: PropertySpec;
        };
    }, {
        readonly id: "association";
        readonly label: "Association";
        readonly description: "Associates a Text Annotation with the BPMN element it explains.";
        readonly documentation: DocumentationLink[];
        readonly sources: ["text-annotation"];
        readonly targets: ("boundary-event" | "call-activity" | "complex-gateway" | "data-object" | "data-store" | "end-event" | "event-based-gateway" | "exclusive-gateway" | "group" | "inclusive-gateway" | "intermediate-catch-event" | "intermediate-throw-event" | "lane" | "message" | "parallel-gateway" | "participant" | "process" | "start-event" | "sub-process" | "task")[];
    }, {
        readonly id: "data-input-association";
        readonly label: "Data Input Association";
        readonly documentation: DocumentationLink[];
        readonly description: "Identifies data read by an activity or supplied as the payload of a throwing event.";
        readonly sources: string[];
        readonly targets: [...string[], "intermediate-throw-event", "end-event"];
    }, {
        readonly id: "data-output-association";
        readonly label: "Data Output Association";
        readonly documentation: DocumentationLink[];
        readonly description: "Identifies data written by an activity or made available by a catching event.";
        readonly sources: [...string[], "start-event", "intermediate-catch-event", "boundary-event"];
        readonly targets: string[];
    }];
    constraints: never[];
};
export {};

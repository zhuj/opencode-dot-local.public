import type { DocumentationLink, PropertySpec } from "../base/notation.ts";
export declare const DFD_SYSTEM_ID = "dfd";
export interface DfdTypeIdentity {
    id?: string;
    systemId?: string;
    localTypeId?: string;
}
/** Use origin metadata, since primary and composed catalogs allocate different IDs. */
export declare function dfdKind(type: DfdTypeIdentity | undefined, fallbackSystemId?: string): string | undefined;
export declare function isDfdDataFlow(type: DfdTypeIdentity | undefined, fallbackSystemId?: string): boolean;
export declare const documentation: DocumentationLink[];
export declare const dfdVocabulary: {
    id: string;
    version: string;
    label: string;
    description: string;
    nodeTypes: [{
        readonly id: "process";
        readonly label: "Process";
        readonly documentation: DocumentationLink[];
        readonly description: "An activity that transforms incoming data into outgoing data. Name the transformation with a verb phrase, such as Validate order.";
        readonly properties: {
            readonly reference: PropertySpec;
            readonly purpose: PropertySpec;
        };
    }, {
        readonly id: "external-entity";
        readonly label: "External entity";
        readonly documentation: DocumentationLink[];
        readonly description: "A person, organization or other system outside the modeled boundary that provides or receives data. It exchanges data with a process.";
        readonly properties: {
            readonly reference: PropertySpec;
            readonly role: PropertySpec;
        };
    }, {
        readonly id: "data-store";
        readonly label: "Data store";
        readonly documentation: DocumentationLink[];
        readonly description: "A collection of information retained for later use. Processes write data into it or read data from it; it does not transform data on its own.";
        readonly properties: {
            readonly reference: PropertySpec;
            readonly contents: PropertySpec;
        };
    }];
    edgeTypes: {
        readonly id: "data-flow";
        readonly label: "Data flow";
        readonly allowParallel: true;
        readonly sources: ("data-store" | "external-entity" | "process")[];
        readonly targets: ("data-store" | "external-entity" | "process")[];
        readonly connections: [{
            readonly source: "external-entity";
            readonly target: "process";
        }, {
            readonly source: "process";
            readonly target: "external-entity";
        }, {
            readonly source: "data-store";
            readonly target: "process";
        }, {
            readonly source: "process";
            readonly target: "data-store";
        }, {
            readonly source: "process";
            readonly target: "process";
        }];
        readonly description: "Data moves from the source to the target. At least one endpoint must be a DFD process. Name the information carried; this arrow does not express control or execution order.";
        readonly documentation: DocumentationLink[];
        readonly properties: {
            readonly data: {
                readonly type: "string" | "number" | "boolean" | "enum";
                readonly label: string;
                readonly description?: string;
                readonly documentation?: DocumentationLink[];
                readonly options?: string[];
                readonly default?: import("../base/notation.ts").Scalar;
                readonly minimum?: number;
                readonly maximum?: number;
                readonly integer?: boolean;
                readonly minLength?: number;
                readonly maxLength?: number;
                readonly format?: "date" | "date-time" | "uri" | "object-reference";
                readonly unit?: string;
                readonly required: true;
            };
            readonly description: PropertySpec;
            readonly format: PropertySpec;
        };
    }[];
    constraints: never[];
};

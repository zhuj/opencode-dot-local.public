import type { DocumentationLink, PropertySpec } from "../base/notation.ts";
export declare const scopeDocs: DocumentationLink[];
export declare const controlDocs: DocumentationLink[];
export declare const wbsVocabulary: {
    id: string;
    version: string;
    label: string;
    description: string;
    nodeTypes: [{
        readonly id: "project";
        readonly label: "Project";
        readonly documentation: DocumentationLink[];
        readonly description: "The root for a project’s scope. Its descendants organize the work required to deliver the project results.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly objective: PropertySpec;
        };
    }, {
        readonly id: "phase";
        readonly label: "Phase";
        readonly documentation: [DocumentationLink, DocumentationLink];
        readonly description: "A lifecycle segment that groups the deliverables or packages for a stage of the project.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly plannedWindow: PropertySpec;
        };
    }, {
        readonly id: "deliverable";
        readonly label: "Deliverable";
        readonly documentation: DocumentationLink[];
        readonly description: "A verifiable product, service or result that can be subdivided into smaller deliverables or managed packages.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly completionCriteria: PropertySpec;
        };
    }, {
        readonly id: "control-account";
        readonly label: "Control Account";
        readonly documentation: DocumentationLink[];
        readonly description: "A management point where an organization takes responsibility for scope, schedule and budget across its packages.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly budgetAmount: {
                type: "string" | "number" | "boolean" | "enum";
                label: string;
                description?: string;
                documentation?: DocumentationLink[];
                required?: boolean;
                options?: string[];
                default?: import("../base/notation.ts").Scalar;
                maximum?: number;
                integer?: boolean;
                minLength?: number;
                maxLength?: number;
                format?: "date" | "date-time" | "uri" | "object-reference";
                unit?: string;
                minimum: number;
            };
            readonly budgetCurrency: PropertySpec;
            readonly plannedWindow: PropertySpec;
        };
    }, {
        readonly id: "work-package";
        readonly label: "Work Package";
        readonly documentation: DocumentationLink[];
        readonly description: "A leaf of the hierarchy where specific work can be assigned, estimated and measured.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly budgetAmount: {
                type: "string" | "number" | "boolean" | "enum";
                label: string;
                description?: string;
                documentation?: DocumentationLink[];
                required?: boolean;
                options?: string[];
                default?: import("../base/notation.ts").Scalar;
                maximum?: number;
                integer?: boolean;
                minLength?: number;
                maxLength?: number;
                format?: "date" | "date-time" | "uri" | "object-reference";
                unit?: string;
                minimum: number;
            };
            readonly budgetCurrency: PropertySpec;
            readonly completionCriteria: PropertySpec;
            readonly plannedWindow: PropertySpec;
            readonly effortHours: {
                readonly type: "string" | "number" | "boolean" | "enum";
                readonly label: string;
                readonly description?: string;
                readonly documentation?: DocumentationLink[];
                readonly required?: boolean;
                readonly options?: string[];
                readonly default?: import("../base/notation.ts").Scalar;
                readonly maximum?: number;
                readonly integer?: boolean;
                readonly minLength?: number;
                readonly maxLength?: number;
                readonly format?: "date" | "date-time" | "uri" | "object-reference";
                readonly minimum: 0;
                readonly unit: "h";
            };
            readonly status: {
                readonly type: "enum";
                readonly label: "Status";
                readonly options: ["planned", "in-progress", "complete"];
                readonly default: "planned";
                readonly description: "The current progress state recorded for the work package.";
                readonly documentation: DocumentationLink[];
            };
        };
    }, {
        readonly id: "planning-package";
        readonly label: "Planning Package";
        readonly documentation: DocumentationLink[];
        readonly description: "Identifiable future work in a control account that still needs to be developed into detailed work packages.";
        readonly properties: {
            readonly wbsCode: PropertySpec;
            readonly scope: PropertySpec;
            readonly owner: PropertySpec;
            readonly budgetAmount: {
                type: "string" | "number" | "boolean" | "enum";
                label: string;
                description?: string;
                documentation?: DocumentationLink[];
                required?: boolean;
                options?: string[];
                default?: import("../base/notation.ts").Scalar;
                maximum?: number;
                integer?: boolean;
                minLength?: number;
                maxLength?: number;
                format?: "date" | "date-time" | "uri" | "object-reference";
                unit?: string;
                minimum: number;
            };
            readonly budgetCurrency: PropertySpec;
            readonly plannedWindow: PropertySpec;
        };
    }];
    edgeTypes: [{
        readonly id: "decomposes";
        readonly label: "Decomposes";
        readonly maxIncoming: 1;
        readonly description: "Connects a scope element to a child containing part of its work. Each child has at most one parent.";
        readonly documentation: [DocumentationLink, DocumentationLink];
        readonly sources: string[];
        readonly targets: string[];
        readonly connections: {
            source: string;
            target: string;
        }[];
    }];
    constraints: {
        kind: "forest";
        edgeTypes: string[];
    }[];
};

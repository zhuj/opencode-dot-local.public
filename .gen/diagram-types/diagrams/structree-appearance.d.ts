import type { BpmnCaption, BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType, Properties } from "./contracts.js";
/** Type identity is deliberately separate from the seven-type legacy Structree profile. */
export interface StructreeTypeIdentity {
    id?: string;
    systemId?: string;
    localTypeId?: string;
    sourceKind?: "dot-local";
    systemVersion?: string;
}
export declare const STRUCTREE_INK = "#172B4D";
export declare const STRUCTREE_LIGHT_INK = "#F8FAFC";
export declare const STRUCTREE_FAMILIES: Readonly<{
    project: Readonly<{
        label: "Project";
        fill: "#E8EDF4";
        color: "#52657C";
    }>;
    intent: Readonly<{
        label: "Intent and requirements";
        fill: "#FFF0CB";
        color: "#947016";
    }>;
    delivery: Readonly<{
        label: "Delivery";
        fill: "#E4EEFC";
        color: "#466DAB";
    }>;
    decisions: Readonly<{
        label: "Decisions and agreements";
        fill: "#F0E7F8";
        color: "#79529A";
    }>;
    structure: Readonly<{
        label: "Structure";
        fill: "#DEF1EF";
        color: "#357C77";
    }>;
    experiments: Readonly<{
        label: "Experiments";
        fill: "#FBE8DC";
        color: "#A15E37";
    }>;
    verification: Readonly<{
        label: "Verification";
        fill: "#E5F0DF";
        color: "#557942";
    }>;
}>;
export type StructreeFamily = keyof typeof STRUCTREE_FAMILIES;
export declare const STRUCTREE_TYPES: Readonly<{
    readonly project: {
        readonly label: "Project";
        readonly family: "project";
        readonly shape: "group";
        readonly icon: "structree-project";
    };
    readonly project_goal: {
        readonly label: "Project goal";
        readonly family: "intent";
        readonly shape: "ellipse";
        readonly icon: "structree-goal";
    };
    readonly prr: {
        readonly label: "PRR";
        readonly family: "intent";
        readonly shape: "document";
        readonly icon: "structree-requirement";
    };
    readonly feature: {
        readonly label: "Feature";
        readonly family: "delivery";
        readonly shape: "rounded";
        readonly icon: "structree-feature";
    };
    readonly scenario: {
        readonly label: "Scenario";
        readonly family: "delivery";
        readonly shape: "rect";
        readonly icon: "structree-scenario";
    };
    readonly scenario_acceptance_criteria: {
        readonly label: "Scenario acceptance criteria";
        readonly family: "intent";
        readonly shape: "rounded";
        readonly icon: "structree-criteria";
    };
    readonly adr: {
        readonly label: "ADR";
        readonly family: "decisions";
        readonly shape: "document";
        readonly icon: "structree-adr";
    };
    readonly contract: {
        readonly label: "Contract";
        readonly family: "decisions";
        readonly shape: "rect";
        readonly icon: "structree-contract";
    };
    readonly interface: {
        readonly label: "Interface";
        readonly family: "structure";
        readonly shape: "component";
        readonly icon: "structree-interface";
    };
    readonly entity: {
        readonly label: "Entity";
        readonly family: "structure";
        readonly shape: "rect";
        readonly icon: "structree-entity";
    };
    readonly experiment: {
        readonly label: "Experiment";
        readonly family: "experiments";
        readonly shape: "hexagon";
        readonly icon: "structree-experiment";
    };
    readonly experiment_run: {
        readonly label: "Experiment run";
        readonly family: "experiments";
        readonly shape: "document";
        readonly icon: "structree-run";
    };
    readonly unit_test: {
        readonly label: "Unit test";
        readonly family: "verification";
        readonly shape: "hexagon";
        readonly icon: "structree-unit-test";
    };
    readonly scenario_test: {
        readonly label: "Scenario test";
        readonly family: "verification";
        readonly shape: "hexagon";
        readonly icon: "structree-scenario-test";
    };
    readonly acceptance_test: {
        readonly label: "Acceptance test";
        readonly family: "verification";
        readonly shape: "hexagon";
        readonly icon: "structree-acceptance-test";
    };
}>;
export type StructreeKind = keyof typeof STRUCTREE_TYPES;
export interface StructreeAppearanceOptions {
    reservedRight?: number;
    reservedBottom?: number;
    headerHeight?: number;
    tightHeader?: boolean;
    title?: string;
    compact?: boolean;
    /** Actual authored status; omitted values never acquire a synthetic lifecycle state. */
    status?: string;
}
export interface StructreeStatusAppearance {
    label: string;
    caption: BpmnCaption;
    primitives: BpmnPrimitive[];
    ink: string;
}
export interface StructreeAppearance {
    kind: StructreeKind;
    family: StructreeFamily;
    shape: NodeShape;
    primitives: BpmnPrimitive[];
    caption: BpmnCaption;
    typeCaption: BpmnCaption;
    typeLabel: string;
    ink: string;
    status?: StructreeStatusAppearance;
}
type GraphicType = StructreeTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
/** A profile name alone is insufficient: legacy Structree uses some of the same IDs. */
export declare function structreeKind(type: StructreeTypeIdentity, fallbackSystemId?: string): StructreeKind | undefined;
export declare function structreeTypeStyle(type: StructreeTypeIdentity, fallbackSystemId?: string): Pick<NodeType, "shape" | "color" | "fill" | "icon"> | undefined;
/** Native projection supplies only authored lifecycle values, never a result inferred from links. */
export declare function structreeStatus(type: StructreeTypeIdentity, properties: Readonly<Properties>): string | undefined;
/** Shared native Structree geometry for canvas, thumbnails, palette and SVG export. */
export declare function structreeAppearance(type: GraphicType, width: number, height: number, options?: StructreeAppearanceOptions): StructreeAppearance | undefined;
export {};

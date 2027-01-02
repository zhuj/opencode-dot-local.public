import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape } from "./contracts.js";
export interface ArchimateTypeDefinition {
    label: string;
    family: "Common" | "Business" | "Application" | "Technology" | "Strategy" | "Motivation" | "Implementation and Migration" | "Junctions";
    shape: NodeShape;
    glyph?: string;
}
export declare const ARCHIMATE_TYPES: {
    readonly role: {
        readonly label: "Role";
        readonly family: "Common";
        readonly shape: "rect";
        readonly glyph: "role";
    };
    readonly collaboration: {
        readonly label: "Collaboration";
        readonly family: "Common";
        readonly shape: "rect";
        readonly glyph: "collaboration";
    };
    readonly path: {
        readonly label: "Path";
        readonly family: "Common";
        readonly shape: "rect";
        readonly glyph: "path";
    };
    readonly service: {
        readonly label: "Service";
        readonly family: "Common";
        readonly shape: "rounded";
        readonly glyph: "service";
    };
    readonly process: {
        readonly label: "Process";
        readonly family: "Common";
        readonly shape: "rounded";
        readonly glyph: "process";
    };
    readonly function: {
        readonly label: "Function";
        readonly family: "Common";
        readonly shape: "rounded";
        readonly glyph: "function";
    };
    readonly event: {
        readonly label: "Event";
        readonly family: "Common";
        readonly shape: "rounded";
        readonly glyph: "event";
    };
    readonly grouping: {
        readonly label: "Grouping";
        readonly family: "Common";
        readonly shape: "rect";
        readonly glyph: "grouping";
    };
    readonly location: {
        readonly label: "Location";
        readonly family: "Common";
        readonly shape: "rect";
        readonly glyph: "location";
    };
    readonly businessActor: {
        readonly label: "Business Actor";
        readonly family: "Business";
        readonly shape: "rect";
        readonly glyph: "actor";
    };
    readonly businessInterface: {
        readonly label: "Business Interface";
        readonly family: "Business";
        readonly shape: "rect";
        readonly glyph: "interface";
    };
    readonly businessObject: {
        readonly label: "Business Object";
        readonly family: "Business";
        readonly shape: "rect";
        readonly glyph: "object";
    };
    readonly product: {
        readonly label: "Product";
        readonly family: "Business";
        readonly shape: "rect";
        readonly glyph: "product";
    };
    readonly applicationComponent: {
        readonly label: "Application Component";
        readonly family: "Application";
        readonly shape: "rect";
        readonly glyph: "application-component";
    };
    readonly applicationInterface: {
        readonly label: "Application Interface";
        readonly family: "Application";
        readonly shape: "rect";
        readonly glyph: "interface";
    };
    readonly dataObject: {
        readonly label: "Data Object";
        readonly family: "Application";
        readonly shape: "rect";
        readonly glyph: "data-object";
    };
    readonly node: {
        readonly label: "Node";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "node";
    };
    readonly device: {
        readonly label: "Device";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "device";
    };
    readonly systemSoftware: {
        readonly label: "System Software";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "system-software";
    };
    readonly technologyInterface: {
        readonly label: "Technology Interface";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "interface";
    };
    readonly communicationNetwork: {
        readonly label: "Communication Network";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "communication-network";
    };
    readonly distributionNetwork: {
        readonly label: "Distribution Network";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "distribution-network";
    };
    readonly equipment: {
        readonly label: "Equipment";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "equipment";
    };
    readonly facility: {
        readonly label: "Facility";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "facility";
    };
    readonly artifact: {
        readonly label: "Artifact";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "artifact";
    };
    readonly material: {
        readonly label: "Material";
        readonly family: "Technology";
        readonly shape: "rect";
        readonly glyph: "material";
    };
    readonly resource: {
        readonly label: "Resource";
        readonly family: "Strategy";
        readonly shape: "rect";
        readonly glyph: "resource";
    };
    readonly capability: {
        readonly label: "Capability";
        readonly family: "Strategy";
        readonly shape: "rounded";
        readonly glyph: "capability";
    };
    readonly valueStream: {
        readonly label: "Value Stream";
        readonly family: "Strategy";
        readonly shape: "rounded";
        readonly glyph: "value-stream";
    };
    readonly courseOfAction: {
        readonly label: "Course of Action";
        readonly family: "Strategy";
        readonly shape: "rounded";
        readonly glyph: "course-of-action";
    };
    readonly stakeholder: {
        readonly label: "Stakeholder";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "stakeholder";
    };
    readonly driver: {
        readonly label: "Driver";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "driver";
    };
    readonly assessment: {
        readonly label: "Assessment";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "assessment";
    };
    readonly goal: {
        readonly label: "Goal";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "goal";
    };
    readonly outcome: {
        readonly label: "Outcome";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "outcome";
    };
    readonly principle: {
        readonly label: "Principle";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "principle";
    };
    readonly requirement: {
        readonly label: "Requirement";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "requirement";
    };
    readonly meaning: {
        readonly label: "Meaning";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "meaning";
    };
    readonly value: {
        readonly label: "Value";
        readonly family: "Motivation";
        readonly shape: "octagon";
        readonly glyph: "value";
    };
    readonly workPackage: {
        readonly label: "Work Package";
        readonly family: "Implementation and Migration";
        readonly shape: "rounded";
        readonly glyph: "work-package";
    };
    readonly deliverable: {
        readonly label: "Deliverable";
        readonly family: "Implementation and Migration";
        readonly shape: "rect";
        readonly glyph: "deliverable";
    };
    readonly plateau: {
        readonly label: "Plateau";
        readonly family: "Implementation and Migration";
        readonly shape: "rect";
        readonly glyph: "plateau";
    };
    readonly andJunction: {
        readonly label: "AND Junction";
        readonly family: "Junctions";
        readonly shape: "junction";
    };
    readonly orJunction: {
        readonly label: "OR Junction";
        readonly family: "Junctions";
        readonly shape: "junction";
    };
};
export interface ArchimateGlyphData {
    viewBox: string;
    children: BpmnPrimitive[];
}
export declare const ARCHIMATE_GLYPHS: Readonly<Record<string, ArchimateGlyphData>>;

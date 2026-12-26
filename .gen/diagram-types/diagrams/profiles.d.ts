import { z } from "zod";
import { type Profile, type PropertySpec, type Scalar } from "./contracts.js";
export declare const identifierSchema: z.ZodString;
export declare const nameSchema: z.ZodString;
export declare const scalarSchema: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>;
export declare const versionSchema: z.ZodString;
export declare function boundedRecord<T extends z.ZodType>(valueSchema: T, limit: number): z.ZodPreprocess<z.ZodRecord<z.ZodString, T>, unknown>;
export declare const propertiesSchema: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>, unknown>;
export declare function propertyValueMatches(spec: PropertySpec, value: Scalar): boolean;
export declare function parseInput<T>(schema: z.ZodType<T>, input: unknown, code: string, message: string): T;
export declare const portsSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
    direction: z.ZodEnum<{
        both: "both";
        in: "in";
        out: "out";
    }>;
    side: z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        right: "right";
        top: "top";
    }>;
    offset: z.ZodOptional<z.ZodNumber>;
    property: z.ZodOptional<z.ZodString>;
    edgeTypes: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>>;
export declare const propertySpecSchema: z.ZodObject<{
    type: z.ZodEnum<{
        boolean: "boolean";
        enum: "enum";
        number: "number";
        string: "string";
    }>;
    label: z.ZodString;
    description: z.ZodOptional<z.ZodString>;
    documentation: z.ZodOptional<z.ZodArray<z.ZodObject<{
        label: z.ZodString;
        url: z.ZodString;
    }, z.core.$strict>>>;
    required: z.ZodOptional<z.ZodBoolean>;
    options: z.ZodOptional<z.ZodArray<z.ZodString>>;
    default: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
    minimum: z.ZodOptional<z.ZodNumber>;
    maximum: z.ZodOptional<z.ZodNumber>;
    integer: z.ZodOptional<z.ZodBoolean>;
    minLength: z.ZodOptional<z.ZodNumber>;
    maxLength: z.ZodOptional<z.ZodNumber>;
    format: z.ZodOptional<z.ZodEnum<{
        date: "date";
        "date-time": "date-time";
        "object-reference": "object-reference";
        uri: "uri";
    }>>;
    unit: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const viewBehaviorShape: {
    purpose: z.ZodOptional<z.ZodString>;
    renderer: z.ZodOptional<z.ZodEnum<{
        class: "class";
        "data-type": "data-type";
        er: "er";
        estimation: "estimation";
        graph: "graph";
        kanban: "kanban";
        matrix: "matrix";
        planning: "planning";
        sequence: "sequence";
        swimlanes: "swimlanes";
        table: "table";
        "use-case": "use-case";
    }>>;
    interaction: z.ZodOptional<z.ZodEnum<{
        calendar: "calendar";
        compartments: "compartments";
        freeform: "freeform";
        hierarchy: "hierarchy";
        lanes: "lanes";
        ordered: "ordered";
        rows: "rows";
    }>>;
};
export declare function validateProfile(input: unknown): Profile;
export declare const builtInProfiles: Profile[];
export declare function compareVersions(left: string, right: string): number;
export declare class ProfileRegistry {
    private readonly entries;
    constructor(extraProfiles?: Profile[]);
    list(): Profile[];
    get(id: string, version?: string): Profile;
    register(input: unknown): Profile;
}

import type { NotationEdge } from "../base/notation.ts";
import { archimateDirectTargets } from "./direct-targets.ts";
declare const elements: ({
    id: string;
    label: string;
    category: "Application";
} | {
    id: string;
    label: string;
    category: "Business";
} | {
    id: string;
    label: string;
    category: "Common";
} | {
    id: string;
    label: string;
    category: "Implementation and Migration";
} | {
    id: string;
    label: string;
    category: "Motivation";
} | {
    id: string;
    label: string;
    category: "Strategy";
} | {
    id: string;
    label: string;
    category: "Technology";
})[];
export type ArchimateDomain = (typeof elements)[number]["category"];
export type ArchimateRelationship = keyof typeof archimateDirectTargets | "association";
export declare const archimateVocabulary: {
    id: string;
    version: string;
    label: string;
    description: string;
    nodeTypes: ({
        id: string;
        label: string;
        category: "Application";
    } | {
        id: string;
        label: string;
        category: "Business";
    } | {
        id: string;
        label: string;
        category: "Common";
    } | {
        id: string;
        label: string;
        category: "Implementation and Migration";
    } | {
        id: string;
        label: string;
        category: "Motivation";
    } | {
        id: string;
        label: string;
        category: "Strategy";
    } | {
        id: string;
        label: string;
        category: "Technology";
    } | {
        readonly id: "andJunction";
        readonly label: "AND Junction";
        readonly category: "Junctions";
        readonly junction: "and";
    } | {
        readonly id: "orJunction";
        readonly label: "OR Junction";
        readonly category: "Junctions";
        readonly junction: "or";
    })[];
    edgeTypes: (Omit<NotationEdge, "connections" | "id" | "sources" | "targets"> & {
        id: ArchimateRelationship;
        category: "Structural" | "Dependency" | "Dynamic" | "Other";
    } & NotationEdge)[];
    constraints: {
        kind: "acyclic";
        edgeTypes: string[];
    }[];
};
export {};

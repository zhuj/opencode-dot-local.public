import type { DocumentationLink } from "../contracts.js";
import type { GraphQueryRequest } from "../graph-query.js";
export type PrefillValue = string | number | boolean | string[];
export type PrefillValues = Record<string, PrefillValue>;
interface ParameterBase {
    id: string;
    label: string;
    description: string;
}
export type PrefillParameter = (ParameterBase & {
    kind: "node";
    nodeTypes: readonly string[];
    default: string;
    optional?: boolean;
    systemId?: string;
    sourceKind?: "dot-local";
}) | (ParameterBase & {
    kind: "nodes";
    nodeTypes: readonly string[];
    default: string[];
    min: number;
    max: number;
    systemId?: string;
    sourceKind?: "dot-local";
}) | (ParameterBase & {
    kind: "boolean";
    default: boolean;
}) | (ParameterBase & {
    kind: "integer";
    default: number;
    min: number;
    max: number;
}) | (ParameterBase & {
    kind: "enum";
    default: string;
    options: readonly {
        value: string;
        label: string;
    }[];
});
/** A semantic path step. IDs refer to local vocabulary IDs, never display labels. */
export interface PrefillRule {
    edges: readonly string[];
    direction: "out" | "in" | "both";
    from?: readonly string[];
    to: readonly string[];
    when?: string;
}
export interface PrefillStage {
    id: string;
    /** A node parameter, or a preceding stage. A stage contains its roots and reached nodes. */
    from: string;
    rules: readonly PrefillRule[];
    /** Parameter name for a bounded breadth-first traversal; omission means one hop. */
    depth?: string;
    when?: string;
    /** Named enum choices keep only subjects with no exact recorded link in the full loaded graph.
     * Covered subjects are removed even when they are anchors; anchors of other types remain context.
     */
    missingLinks?: {
        parameter: string;
        cases: readonly {
            value: string;
            nodeTypes: readonly string[];
            rules: readonly PrefillRule[];
        }[];
    };
}
export interface PrefillRecipe {
    id: string;
    version: number;
    systemId: "safe" | "archimate4" | "structree" | "any";
    /** Isolate canonical native records from historical diagram types with the same local names. */
    sourceKind?: "dot-local";
    label: string;
    description: string;
    parameters: readonly PrefillParameter[];
    stages: readonly PrefillStage[];
    documentation: readonly DocumentationLink[];
    /** No traversal: all existing objects of the selected compatible types. */
    inventory?: boolean;
    /** Generic graph queries own their dialog separately and only select existing graph identities. */
    graph?: "neighborhood" | "connect";
}
export interface PrefillTypeOption {
    id: string;
    label: string;
    selected: boolean;
}
export interface PrefillTypeSelection {
    nodeTypes?: readonly string[];
    edgeTypes?: readonly string[];
}
export interface CompiledViewPrefill {
    recipe: PrefillRecipe;
    values: PrefillValues;
    request: GraphQueryRequest;
    nodeTypes: string[];
    edgeTypes: string[];
    /** Saved sources must inspect the full model before the compiled output type restrictions. */
    requiresModelScope?: boolean;
}
export {};

import type { Profile, ViewType } from "../contracts.js";
/** Native v2 records only; historical Structree diagram objects are a different vocabulary. */
export declare const structreeViewNodeTypes: readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "experiment", "experiment_run", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"];
type StructreeNodeType = (typeof structreeViewNodeTypes)[number];
export interface StructreeViewPreset {
    readonly id: string;
    readonly label: string;
    readonly description: string;
    /** At least one real anchor type must exist in a partial mounted catalog. */
    readonly anchorTypes: readonly StructreeNodeType[];
    readonly nodeTypes: readonly StructreeNodeType[];
    readonly edgeTypes: readonly string[];
}
/** Stakeholder scopes are explicit. Query recipes choose instances within these scopes. */
export declare const structreeViewPresets: readonly StructreeViewPreset[];
/** Live catalogs may omit types or relations; no preset advertises unavailable endpoints. */
export declare function structreeViewTypes(profile: Pick<Profile, "id" | "version" | "nodeTypes" | "edgeTypes">): ViewType[];
export {};

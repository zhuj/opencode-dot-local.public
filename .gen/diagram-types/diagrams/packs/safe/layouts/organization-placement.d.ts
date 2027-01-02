import type { TypedLayoutContext } from "../../../typed-layout/contracts.js";
export declare const safeOrganizationKinds: Set<string>;
/** Center recorded organization parents on their visible descendant team lanes. */
export declare function organizationPlacement(context: TypedLayoutContext, teams: readonly string[]): {
    columns: Map<string, number>;
    rows: Map<string, number>;
    teamColumn: number;
    warnings: string[];
};

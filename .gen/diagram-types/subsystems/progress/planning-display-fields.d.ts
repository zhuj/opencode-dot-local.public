/**
 * String fields the read-only planning display projection picks from a
 * decoded native planning record, beside the schemas that declare them:
 * the common picked fields plus each kind's own.
 *
 * This leaf module intentionally has no imports: the browser-side planning
 * preview reaches it through planning-display.ts, and importing the Effect
 * schemas (schemas.ts -> lib/base-schema) would pull host-only code into
 * the browser bundle. This leaf is the single source for the pick table.
 */
export declare const PlanningDisplayFields: {
    readonly common: readonly ["owner", "description", "status"];
    readonly byKind: {
        readonly planning_scope: readonly ["horizonStart", "horizonFinish", "statusDate"];
        readonly planning_phase: readonly [];
        readonly planning_milestone: readonly ["date", "evidence"];
        readonly planning_sync_point: readonly ["date", "policy"];
    };
};

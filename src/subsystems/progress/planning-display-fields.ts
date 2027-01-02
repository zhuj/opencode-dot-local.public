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
export const PlanningDisplayFields = {
  common: ["owner", "description", "status"],
  byKind: {
    planning_scope: ["horizonStart", "horizonFinish", "statusDate"],
    planning_phase: [],
    planning_milestone: ["date", "evidence"],
    planning_sync_point: ["date", "policy"],
  },
} as const;

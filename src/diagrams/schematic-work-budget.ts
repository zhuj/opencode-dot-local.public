/**
 * A deterministic comparison-unit budget for optional refinement. Geometry
 * checks precharge a conservative pair envelope; track and caption lookups
 * charge inspected candidates. This is independent of wall-clock speed, not
 * a promise that every engine instruction has the same computational cost.
 */
export class SchematicWorkBudget {
  readonly limit: number;
  used = 0;
  exhausted = false;

  constructor(
    limit = 200_000_000,
    private readonly shouldStop?: () => boolean,
  ) {
    if (!Number.isSafeInteger(limit) || limit < 0)
      throw new RangeError("The routing work budget must be a non-negative safe integer.");
    this.limit = limit;
  }

  consume(units: number): boolean {
    if (!Number.isSafeInteger(units) || units < 0)
      throw new RangeError("Routing work units must be a non-negative safe integer.");
    if (this.exhausted || this.shouldStop?.()) {
      this.exhausted = true;
      return false;
    }
    if (units > this.limit - this.used) {
      this.exhausted = true;
      return false;
    }
    this.used += units;
    return true;
  }
}

/**
 * A deterministic comparison-unit budget for optional refinement. Geometry
 * checks precharge a conservative pair envelope; track and caption lookups
 * charge inspected candidates. This is independent of wall-clock speed, not
 * a promise that every engine instruction has the same computational cost.
 */
export declare class SchematicWorkBudget {
    private readonly shouldStop?;
    readonly limit: number;
    used: number;
    exhausted: boolean;
    constructor(limit?: number, shouldStop?: (() => boolean) | undefined);
    consume(units: number): boolean;
}

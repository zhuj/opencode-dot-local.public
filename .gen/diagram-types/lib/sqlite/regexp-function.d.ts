import type { SqlDatabase } from "./driver.ts";
/** A bounded cache for the supplied REGEXP helper; patterns remain trusted application input. */
export declare class RegexpFunction {
    private readonly cache;
    register(db: SqlDatabase): boolean;
}

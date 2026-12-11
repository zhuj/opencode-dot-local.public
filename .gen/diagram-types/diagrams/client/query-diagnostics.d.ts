import type { ModelSnapshot } from "../contracts.js";
/** Worker failures carry their query ID; draft validation can fail before a job exists. */
export declare function logQueryFailure(error: unknown, operation: string, snapshot: ModelSnapshot, viewId?: string): boolean;

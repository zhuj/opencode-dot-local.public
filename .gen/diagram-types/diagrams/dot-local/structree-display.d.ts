import type { Properties } from "../contracts.js";
/** Read-only presentation hint from an already decoded native Structree record.
 * A run's verdict belongs to that run; it never changes a linked test or criterion. */
export declare function structreeDisplayProperties(type: string, decoded: unknown): Properties;

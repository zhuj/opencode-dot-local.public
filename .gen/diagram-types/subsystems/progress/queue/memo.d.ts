import type { ObjectFacade } from "../../../lib/types.ts";
/**
 * One memoizing facade view per guarded mutation. The write lock serializes
 * mutations and the guard path is read-only until it returns, so a short-lived
 * cache of identity-keyed reads is equivalent to re-reading, at a fraction of
 * the filesystem work. Never shared across mutations or call sites.
 */
export declare function memoizingFacade(facade: ObjectFacade): ObjectFacade;

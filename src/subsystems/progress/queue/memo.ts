import type { ObjectFacade, ReadObject } from "../../../lib/types.ts";
import { inheritWorkflowProfile } from "../../workflows/workflow-profiles.ts";

/**
 * One memoizing facade view per guarded mutation. The write lock serializes
 * mutations and the guard path is read-only until it returns, so a short-lived
 * cache of identity-keyed reads is equivalent to re-reading, at a fraction of
 * the filesystem work. Never shared across mutations or call sites.
 */
export function memoizingFacade(facade: ObjectFacade): ObjectFacade {
  const cache = new Map<string, Promise<ReadObject>>();
  const get = (type: string, id: string, signal?: AbortSignal): Promise<ReadObject> => {
    signal?.throwIfAborted();
    const key = `${type}/${id.toLowerCase()}`;
    let pending = cache.get(key);
    if (pending === undefined) {
      pending = facade.get(type, id, signal);
      cache.set(key, pending);
    }
    return pending;
  };
  const wrapper = Object.create(facade) as ObjectFacade;
  wrapper.get = get;
  // The wrapper shares the host's declared context (projectRoot, profile, operations),
  // exactly like the workflow guards do.
  inheritWorkflowProfile(facade, wrapper);
  return wrapper;
}

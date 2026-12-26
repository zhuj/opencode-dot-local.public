import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, ObjectListOptions } from "../../lib/types.ts";
import { purgeDeletedObject } from "./mutations.ts";
import { supportsObjectLifecycle } from "./object-lifecycle.ts";

const DAY_MS = 86_400_000;
const BATCH_SIZE = 100;
const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export interface ObjectGcConfig {
  readonly enabled: boolean;
  readonly retentionDays: number;
}

export function readObjectGcConfig(config: object): ObjectGcConfig {
  const raw: unknown = Reflect.get(config, "garbageCollection");
  if (raw === undefined) return { enabled: true, retentionDays: 7 };
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new FrameworkError("CONFIG", "garbageCollection must be an object.");
  if (Object.keys(raw).some((key) => key !== "enabled" && key !== "retentionDays"))
    throw new FrameworkError("CONFIG", "Unknown garbageCollection setting.");
  const enabled: unknown = "enabled" in raw ? raw.enabled : true;
  const retentionDays: unknown = "retentionDays" in raw ? raw.retentionDays : 7;
  if (
    typeof enabled !== "boolean" ||
    typeof retentionDays !== "number" ||
    !Number.isSafeInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 3650
  )
    throw new FrameworkError(
      "CONFIG",
      "Set garbageCollection.enabled to a boolean and retentionDays to 1..3650 days.",
    );
  return { enabled, retentionDays };
}

export async function collectDeletedObjects(
  facade: ObjectFacade,
  options: ObjectGcConfig & { readonly now?: Date },
  signal?: AbortSignal,
): Promise<number> {
  if (!options.enabled) return 0;
  const cutoff = (options.now ?? new Date()).getTime() - options.retentionDays * DAY_MS;
  let purged = 0;
  for (const definition of facade.definitions.filter(supportsObjectLifecycle)) {
    const candidates: { type: string; id: string; expectedChecksum: string; cutoff: number }[] = [];
    let position: { readonly cursor?: string; readonly offset?: number } = {};
    let incomplete = false;
    do {
      signal?.throwIfAborted();
      const options: ObjectListOptions = {
        visibility: "hidden",
        limit: BATCH_SIZE,
        includeBody: false,
        ...position,
      };
      const page = await facade.list(definition.name, options, signal);
      if (page.complete === false) {
        incomplete = true;
        break;
      }
      for (const item of page.objects) {
        if (item.partial || item.assurance) continue;
        const stamp: unknown = Reflect.get(item.object, "deletedAt");
        if (stamp instanceof Date && stamp.getTime() <= cutoff)
          candidates.push({
            type: item.type,
            id: item.object.id,
            expectedChecksum: item.checksum,
            cutoff,
          });
        if (candidates.length === BATCH_SIZE) break;
      }
      if (!page.continuation) break;
      position = page.continuation.cursor
        ? { cursor: page.continuation.cursor }
        : { offset: page.continuation.offset };
    } while (candidates.length < BATCH_SIZE);
    if (incomplete) continue;
    for (const candidate of candidates) {
      signal?.throwIfAborted();
      try {
        await purgeDeletedObject(facade, candidate, signal);
        purged++;
      } catch (error) {
        if (
          !(error instanceof FrameworkError) ||
          !["CHECKSUM_CONFLICT", "LIFECYCLE_CONFLICT", "NOT_FOUND", "STALE_CLAIM"].includes(
            error.code,
          )
        )
          throw error;
      }
    }
  }
  return purged;
}

export function scheduleObjectGc(
  facade: ObjectFacade,
  config: ObjectGcConfig,
  host: { readonly ready: () => boolean; readonly reportError: (error: unknown) => void },
): () => Promise<void> {
  if (!config.enabled) return async () => {};
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  const schedule = (delay: number) => {
    if (controller.signal.aborted) return;
    timer = setTimeout(() => {
      if (!host.ready()) {
        schedule(30_000);
        return;
      }
      pending = collectDeletedObjects(facade, config, controller.signal)
        .then(() => undefined)
        .catch((error: unknown) => {
          if (!controller.signal.aborted) host.reportError(error);
        })
        .finally(() => schedule(CHECK_INTERVAL_MS));
    }, delay);
    timer.unref();
  };
  schedule(30_000);
  return async () => {
    controller.abort();
    clearTimeout(timer);
    await pending;
  };
}

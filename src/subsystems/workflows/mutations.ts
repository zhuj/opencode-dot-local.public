import { randomUUID } from "node:crypto";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectMutationRequest, ObjectMutationResult } from "../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import { isObjectHidden } from "../../lib/object-visibility.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { guardTaskMutation, hasTaskContract, workParentId } from "../progress/queue/guards.ts";
import {
  isProgressDefinition,
  isTaskQueueDefinition,
  isTasksAvailable,
} from "../progress/registry.ts";
import { completeWorkItem } from "../progress/source.ts";
import {
  guardSafeObservation,
  isSafeObservationType,
  requireNewSafeObservation,
} from "../safe/observation-guard.ts";
import { isSafeObservationDefinition } from "../safe/registry.ts";
import {
  assertNoLifecycleValues,
  changeObjectLifecycle,
  type ObjectLifecycleAction,
  supportsObjectLifecycle,
} from "./object-lifecycle.ts";
import { getWorkflowProfile, inheritWorkflowProfile } from "./workflow-profiles.ts";

export interface WorkflowMutationRequest extends ObjectMutationRequest {
  readonly claimToken?: string;
}
const underlying = new WeakMap<ObjectFacade, ObjectFacade>();
const wrappers = new WeakMap<ObjectFacade, ObjectFacade>();

function managedType(facade: ObjectFacade, type: string): boolean {
  const definition = facade.definitions.find((item) => item.name === type);
  return definition !== undefined && supportsObjectLifecycle(definition);
}

function requireVisible(current: StoredObject | null): void {
  if (current && isObjectHidden(current.object))
    throw new FrameworkError("NOT_FOUND", "Restore the hidden object before changing it.");
}

async function lifecycleChange(
  facade: ObjectFacade,
  current: StoredObject | null,
  action: ObjectLifecycleAction,
  signal?: AbortSignal,
  now = new Date(),
) {
  if (!current) throw new FrameworkError("NOT_FOUND", "No matching object source.");
  const change = changeObjectLifecycle(current, action, now);
  if (action === "delete" || action === "archive") {
    await guardTaskMutation(facade, current.type, current, { delete: true }, signal);
    return change;
  }
  return isObjectHidden(change.object)
    ? change
    : guardTaskMutation(facade, current.type, current, change, signal);
}

interface ObjectLifecycleRequest {
  readonly type: string;
  readonly id: string;
  readonly expectedChecksum: string;
  readonly action: Exclude<ObjectLifecycleAction, "delete">;
}

export async function mutateObjectLifecycle(
  facade: ObjectFacade,
  { type, id, expectedChecksum, action }: ObjectLifecycleRequest,
  signal?: AbortSignal,
): Promise<StoredObject> {
  const { result } = await mutateObjectLifecycleWithReceipt(
    facade,
    { type, id, expectedChecksum, action },
    signal,
  );
  return result;
}

export async function mutateObjectLifecycleWithReceipt(
  facade: ObjectFacade,
  request: ObjectLifecycleRequest & { readonly requestId?: string },
  signal?: AbortSignal,
): Promise<{ readonly receipt: ObjectMutationResult["receipt"]; readonly result: StoredObject }> {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
  const writer = underlying.get(facade) ?? facade;
  if (!writer.mutate || !managedType(facade, request.type))
    throw new FrameworkError("CAPABILITY_UNAVAILABLE", "This type has no lifecycle writer.");
  const updated = await writer.mutate(
    {
      type: request.type,
      id: request.id.toLowerCase(),
      requestId: request.requestId ?? `lifecycle-${randomUUID()}`,
      expectedChecksum: request.expectedChecksum,
      // Keep opt-in requests distinct from legacy lifecycle records in the shared journal.
      payload:
        request.requestId === undefined
          ? { operation: request.action }
          : { workflow: "object-lifecycle", operation: request.action },
      change: (current) => {
        // Do not strand a claim on an object that its owner can no longer read.
        assertWorkflowClaim(facade, current);
        return lifecycleChange(facade, current, request.action, signal);
      },
    },
    signal,
  );
  if ("deleted" in updated.result)
    throw new FrameworkError("INTERNAL", "A reversible transition removed an object source.");
  return { receipt: updated.receipt, result: updated.result };
}

/** Only collection can turn a guarded lifecycle tombstone into an actual unlink. */
export async function purgeDeletedObject(
  facade: ObjectFacade,
  request: {
    readonly type: string;
    readonly id: string;
    readonly expectedChecksum: string;
    readonly cutoff: number;
  },
  signal?: AbortSignal,
): Promise<void> {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
  const guarded = withWorkflowGuards(facade);
  const writer = underlying.get(guarded);
  if (!writer?.mutate || !managedType(facade, request.type))
    throw new FrameworkError("CAPABILITY_UNAVAILABLE", "This type has no lifecycle writer.");
  await writer.mutate(
    {
      type: request.type,
      id: request.id,
      requestId: `lifecycle-purge-${randomUUID()}`,
      expectedChecksum: request.expectedChecksum,
      payload: { operation: "purge" },
      change(current) {
        if (!current) throw new FrameworkError("NOT_FOUND", "The deleted object no longer exists.");
        const stamp: unknown = Reflect.get(current.object, "deletedAt");
        if (!(stamp instanceof Date) || !(stamp.getTime() <= request.cutoff))
          throw new FrameworkError(
            "LIFECYCLE_CONFLICT",
            "The object is not eligible for collection.",
          );
        assertWorkflowClaim(facade, current);
        return { delete: true };
      },
    },
    signal,
  );
}

function assertClaimFieldsUnchanged(current: StoredObject | null, object: unknown): void {
  const before = current ? completeWorkItem(current).object : undefined;
  const candidate =
    object && typeof object === "object"
      ? (object as { claim?: unknown; claimFence?: unknown })
      : {};
  if (
    mutationFingerprint(candidate.claim ?? null) !== mutationFingerprint(before?.claim ?? null) ||
    candidate.claimFence !== before?.claimFence
  )
    throw new FrameworkError(
      "CLAIM_PROTOCOL",
      "Claim fields can only be changed through claim, renew or release.",
    );
}

export function assertWorkflowClaim(
  facade: ObjectFacade,
  current: StoredObject | null,
  token?: string,
): void {
  if (current?.type !== "work_item" || !facade.definitions.some(isProgressDefinition)) return;
  const claim = completeWorkItem(current).object.claim;
  if (!claim) {
    if (token !== undefined)
      throw new FrameworkError("STALE_CLAIM", "This claim has been released or superseded.");
    return;
  }
  if (claim.token !== token || Date.parse(claim.expiresAt) <= Date.now())
    throw new FrameworkError(
      "STALE_CLAIM",
      "A current unexpired claim token is required to change this work item.",
    );
}

/** All application writes use the same source lock; claims fence every supported mutation route. */
export async function mutateWorkflow(
  facade: ObjectFacade,
  request: WorkflowMutationRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
  const writer = underlying.get(facade) ?? facade;
  if (!writer.mutate)
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "The host does not implement durable guarded mutations.",
    );
  const payload =
    request.payload && typeof request.payload === "object" && !Array.isArray(request.payload)
      ? Object.fromEntries(Object.entries(request.payload).filter(([key]) => key !== "claimToken"))
      : request.payload;
  return writer.mutate(
    {
      ...request,
      payload,
      change: (current) => guardWorkflowMutation(facade, request, current, signal),
    },
    signal,
  );
}

/** Validate the same application policy for a prepared multi-source transaction.
 * The caller must hold the native source lease and bind the observed checksums.
 * A frozen timestamp lets lifecycle disposal remain part of the exact reviewed plan.
 */
export async function guardWorkflowMutation(
  facade: ObjectFacade,
  request: WorkflowMutationRequest,
  current: StoredObject | null,
  signal?: AbortSignal,
  now = new Date(),
) {
  if (getWorkflowProfile(facade) === "strict-read-only")
    throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
  assertWorkflowClaim(facade, current, request.claimToken);
  const change = await request.change(current);
  if (managedType(facade, request.type)) {
    if ("delete" in change) {
      assertWorkflowClaim(facade, current);
      if (typeof request.expectedChecksum !== "string" || !request.expectedChecksum)
        throw new FrameworkError("VALIDATION_ERROR", "Deletion requires a current checksum.");
      return lifecycleChange(facade, current, "delete", signal, now);
    }
    requireVisible(current);
    assertNoLifecycleValues(change.object);
  }
  if (isSafeObservationType(facade, request.type)) {
    await guardSafeObservation(facade, current, change, signal);
    return change;
  }
  if (
    request.type === "work_item" &&
    facade.definitions.some(isProgressDefinition) &&
    !("delete" in change)
  )
    assertClaimFieldsUnchanged(current, change.object);
  return guardTaskMutation(facade, request.type, current, change, signal);
}

/** Coordination is an application operation, never a general-purpose metadata convention. */
export async function mutateClaim(
  facade: ObjectFacade,
  request: ObjectMutationRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const writer = underlying.get(facade) ?? facade;
  if (!writer.mutate)
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "The host does not implement atomic claim coordination.",
    );
  return writer.mutate(
    {
      ...request,
      change(current) {
        requireVisible(current);
        return request.change(current);
      },
    },
    signal,
  );
}

export function withWorkflowGuards<T extends ObjectFacade>(facade: T): T {
  const progress = facade.definitions.some(isProgressDefinition);
  if (
    !progress &&
    !facade.definitions.some(isTaskQueueDefinition) &&
    !facade.definitions.some(isSafeObservationDefinition) &&
    !facade.definitions.some(supportsObjectLifecycle)
  )
    return facade;
  if (underlying.has(facade)) return facade;
  const known = wrappers.get(facade);
  if (known) return known as T;
  // Keep ordinary hosts on their original identity so internal method calls and
  // instrumentation see the same object. Frozen plugin facades get a bound adapter.
  const writer = Object.create(facade) as T;
  const guarded = Object.isExtensible(facade) ? facade : (Object.create(facade) as T);
  const defineOn = (target: object, key: PropertyKey, value: unknown) =>
    Object.defineProperty(target, key, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  const define = (key: PropertyKey, value: unknown) => defineOn(guarded, key, value);
  let prototype: object | null = facade;
  const bound = new Set<PropertyKey>();
  while (prototype && prototype !== Object.prototype) {
    for (const key of Reflect.ownKeys(prototype)) {
      if (key === "constructor" || bound.has(key)) continue;
      bound.add(key);
      const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
      if (typeof descriptor?.value === "function") {
        const method = descriptor.value.bind(facade);
        defineOn(writer, key, method);
        if (guarded !== facade) define(key, method);
      }
    }
    prototype = Object.getPrototypeOf(prototype);
  }
  define("create", async (type: string, object: unknown, body?: string, signal?: AbortSignal) => {
    if (managedType(facade, type)) assertNoLifecycleValues(object);
    const safeObservation = isSafeObservationType(facade, type);
    if (
      type === "work_item" &&
      progress &&
      object &&
      typeof object === "object" &&
      ("claim" in object || "claimFence" in object)
    )
      throw new FrameworkError(
        "CLAIM_PROTOCOL",
        "Claims can only be created through the claim operation.",
      );
    if (
      safeObservation ||
      (type === "task_queue" && facade.definitions.some(isTaskQueueDefinition)) ||
      (type === "work_item" &&
        facade.definitions.some(isProgressDefinition) &&
        (hasTaskContract(object) ||
          (isTasksAvailable(facade) && workParentId(object) !== undefined)))
    ) {
      if (
        !object ||
        typeof object !== "object" ||
        !("id" in object) ||
        typeof object.id !== "string"
      )
        throw new FrameworkError(
          "VALIDATION_ERROR",
          safeObservation
            ? "An observation requires an identifier."
            : "A task source requires an identifier.",
        );
      if (!writer.mutate && !hasTaskContract(object) && type === "work_item") {
        await guardTaskMutation(facade, type, null, { object, body: body ?? "" }, signal);
        return writer.create(type, object, body, signal);
      }
      const created = await mutateWorkflow(
        guarded,
        {
          requestId: `legacy-create-${randomUUID()}`,
          type,
          id: object.id.toLowerCase(),
          payload: { operation: "legacy-create", object, body: body ?? "" },
          change: (current) => {
            if (current) throw new FrameworkError("ALREADY_EXISTS", "The object already exists.");
            return { object, body: body ?? "" };
          },
        },
        signal,
      );
      if ("deleted" in created.result)
        throw new FrameworkError("INTERNAL", "Create returned a deletion receipt.");
      return created.result;
    }
    return writer.create(type, object, body, signal);
  });
  if (writer.mutate)
    define("mutate", (request: ObjectMutationRequest, signal?: AbortSignal) =>
      mutateWorkflow(guarded, request, signal),
    );
  define(
    "update",
    async (
      type: string,
      id: string,
      object: unknown,
      body: string,
      expectedChecksum: string,
      signal?: AbortSignal,
    ) => {
      if (isSafeObservationType(facade, type)) requireNewSafeObservation();
      if (managedType(facade, type)) assertNoLifecycleValues(object);
      const taskQueue = type === "task_queue" && facade.definitions.some(isTaskQueueDefinition);
      if (!(type === "work_item" && progress) && !taskQueue)
        return writer.update(type, id, object, body, expectedChecksum, signal);
      if (!writer.mutate) {
        if (taskQueue || hasTaskContract(object))
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Task writes require durable guarded mutations.",
          );
        const current = completeWorkItem(await facade.get(type, id, signal));
        if (current.object.task)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Task writes require durable guarded mutations.",
          );
        assertWorkflowClaim(facade, current);
        assertClaimFieldsUnchanged(current, object);
        await guardTaskMutation(facade, type, current, { object, body }, signal);
        return writer.update(type, id, object, body, expectedChecksum, signal);
      }
      const updated = await mutateWorkflow(
        guarded,
        {
          requestId: `legacy-update-${randomUUID()}`,
          type,
          id: id.toLowerCase(),
          payload: { operation: "legacy-update", object, body, expectedChecksum },
          ...(facade.config?.writes?.checksumGuard || taskQueue || hasTaskContract(object)
            ? { expectedChecksum }
            : {}),
          change: (current) => {
            if (!current)
              throw new FrameworkError("NOT_FOUND", "Cannot update a missing workflow object.");
            return { object, body };
          },
        },
        signal,
      );
      if ("deleted" in updated.result)
        throw new FrameworkError("INTERNAL", "Update returned a deletion receipt.");
      return updated.result;
    },
  );
  define(
    "delete",
    async (type: string, id: string, expectedChecksum: string, signal?: AbortSignal) => {
      if (managedType(facade, type)) {
        if (!writer.mutate)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Soft deletion requires a guarded writer.",
          );
        const deleted = await mutateWorkflow(
          guarded,
          {
            requestId: `lifecycle-delete-${randomUUID()}`,
            type,
            id: id.toLowerCase(),
            expectedChecksum,
            payload: { operation: "delete" },
            change: () => ({ delete: true }),
          },
          signal,
        );
        return { type, id: deleted.receipt.id, deleted: true as const };
      }
      if (isSafeObservationType(facade, type)) requireNewSafeObservation();
      const taskQueue = type === "task_queue" && facade.definitions.some(isTaskQueueDefinition);
      const taskProject = type === "project" && isTasksAvailable(facade);
      if (!(type === "work_item" && progress) && !taskQueue && !taskProject)
        return writer.delete(type, id, expectedChecksum, signal);
      if (!writer.mutate) {
        if (taskQueue)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Task graph writes require durable guarded mutations.",
          );
        if (taskProject)
          // Compatibility hosts cannot observe the inventory under a write lock, so a
          // best-effort delete could race a queue created between check and write.
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Task graph writes require durable guarded mutations.",
          );
        const current = completeWorkItem(await facade.get(type, id, signal));
        if (current.object.task)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Task writes require durable guarded mutations.",
          );
        assertWorkflowClaim(facade, current);
        return writer.delete(type, id, expectedChecksum, signal);
      }
      const deleted = await mutateWorkflow(
        guarded,
        {
          requestId: `legacy-delete-${randomUUID()}`,
          type,
          id: id.toLowerCase(),
          payload: { operation: "legacy-delete", expectedChecksum },
          ...(facade.config?.writes?.checksumGuard || taskQueue ? { expectedChecksum } : {}),
          change: (current) => {
            // Check the source observed under the mutation lock: an earlier legacy
            // record may have been replaced by a queued task at the same ID.
            if (current && hasTaskContract(current.object) && current.checksum !== expectedChecksum)
              throw new FrameworkError("CHECKSUM_CONFLICT", "The task changed since it was read.", {
                actualChecksum: current.checksum,
              });
            return { delete: true };
          },
        },
        signal,
      );
      return { type, id: deleted.receipt.id, deleted: true as const };
    },
  );
  underlying.set(guarded, writer);
  wrappers.set(facade, guarded);
  inheritWorkflowProfile(facade, guarded);
  return guarded;
}

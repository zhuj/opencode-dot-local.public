import { createHash } from "node:crypto";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectMutationRequest } from "../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectFacade, ReadObject, StoredObject } from "../../lib/types.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { mutateWorkflow } from "./mutations.ts";
import type {
  WorkflowFinding,
  WorkflowReceipt,
  WorkflowSourceRevision,
  WorkflowTargetChange,
} from "./workflow-record-schemas.ts";

function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right, "en"))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  return value;
}

/** Stable operation identities depend on the accepted contract, never on the retry's clock. */
export function workflowDigest(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)) ?? "undefined", "utf8")
    .digest("hex");
}

export function operationRequestId(kind: string, identity: unknown): string {
  return `${kind}-${workflowDigest(identity)}`;
}

/** A public composite call has its own identity; retries may use replacement coordination credentials. */
export async function bindCompositeRequest(
  facade: ObjectFacade,
  operation: string,
  request: {
    readonly ownerId: string;
    readonly requestId: string;
    readonly claimToken?: string;
    readonly expectedChecksum?: string;
  },
  signal?: AbortSignal,
  contract?: unknown,
) {
  const intent = {
    ...Object.fromEntries(
      Object.entries(request).filter(
        ([key]) => !["requestId", "claimToken", "targetClaims"].includes(key),
      ),
    ),
    ownerId: request.ownerId.toLowerCase(),
  };
  return mutateWorkflow(
    facade,
    {
      requestId: request.requestId,
      type: "work_item",
      id: request.ownerId.toLowerCase(),
      payload: { operation, request: intent, contract },
      ...(request.expectedChecksum === undefined
        ? {}
        : { expectedChecksum: request.expectedChecksum }),
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: (current) => {
        const source = requireWork(current);
        // Only the authoritative receipt is new. The owner keeps exactly its existing bytes and live state.
        return { object: source.object, body: source.body };
      },
    },
    signal,
  );
}

export function assertReceiptMatches(
  receipt: WorkflowReceipt,
  request: Pick<
    ObjectMutationRequest,
    "requestId" | "type" | "id" | "payload" | "expectedChecksum"
  >,
): void {
  const expectedPayload = mutationFingerprint({
    type: request.type,
    id: request.id,
    expectedChecksum: request.expectedChecksum,
    payload: request.payload,
  });
  if (
    receipt.requestId !== request.requestId ||
    receipt.type !== request.type ||
    receipt.id !== request.id ||
    receipt.payloadHash !== expectedPayload ||
    receipt.checksum === null
  )
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "A publication receipt does not belong to its declared target and exact accepted step.",
    );
}

export function sourceRevision(source: StoredObject): WorkflowSourceRevision {
  return {
    type: source.type,
    id: source.object.id,
    path: source.path,
    checksum: source.checksum,
  };
}

export function requireComplete(source: ReadObject): StoredObject {
  if (source.partial || source.assurance)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "Workflow publication requires a complete source with verified identity.",
      { type: source.type, id: source.object.id, path: source.path },
    );
  return source;
}

export function requireWork(source: StoredObject | null) {
  if (source === null) throw new FrameworkError("NOT_FOUND", "The owning work item is missing.");
  return completeWorkItem(source);
}

export async function readOptional(
  facade: ObjectFacade,
  type: string,
  id: string,
  signal?: AbortSignal,
): Promise<StoredObject | null> {
  try {
    return requireComplete(await facade.get(type, id, signal));
  } catch (error) {
    if (error instanceof FrameworkError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export function errorFinding(
  error: unknown,
  type: string,
  id: string,
  field?: string,
): WorkflowFinding {
  return {
    code: error instanceof FrameworkError ? error.code : "SOURCE_UNAVAILABLE",
    message:
      error instanceof FrameworkError
        ? error.message.slice(0, 4000)
        : "The source could not be inspected; its state remains unknown.",
    repairOwner: { type, id },
    ...(field === undefined ? {} : { field }),
    category: "structural",
    severity: "error",
  };
}

export function assertHistoricalArraysPreserved(current: StoredObject, candidate: unknown): void {
  const previous = current.object as unknown as Record<string, unknown>;
  const next = candidate as Record<string, unknown>;
  for (const key of [
    "evidences",
    "reviews",
    "checkpoints",
    "verificationObservations",
    "discoveryEntries",
  ]) {
    const before = previous[key];
    if (!Array.isArray(before)) continue;
    const after = next[key];
    if (
      !Array.isArray(after) ||
      after.length < before.length ||
      before.some((entry, index) => workflowDigest(entry) !== workflowDigest(after[index]))
    )
      throw new FrameworkError(
        "HISTORY_CONFLICT",
        `A scoped proposal must preserve existing ${key}; append new evidence instead of rewriting history.`,
      );
  }
}

/** Validate the exact proposed snapshot at preview; applying it still requires a fresh guarded read. */
export async function validateTargetChange(
  facade: ObjectFacade,
  target: WorkflowTargetChange,
  signal?: AbortSignal,
) {
  const registry = new ObjectRegistry(facade.definitions);
  const object = registry.decode(target.type, target.object);
  if (object.id !== target.id.toLowerCase())
    throw new FrameworkError("IMMUTABLE_ID", "The target id must equal the proposed object's id.");
  const current = await readOptional(facade, target.type, target.id, signal);
  if (target.mode === "create") {
    if (target.expectedChecksum !== undefined)
      throw new FrameworkError("VALIDATION_ERROR", "A create proposal has no base checksum.");
    if (current !== null)
      throw new FrameworkError(
        "ALREADY_EXISTS",
        "The proposed target already exists; revise it explicitly.",
      );
  } else {
    if (current === null) throw new FrameworkError("NOT_FOUND", "The revision target is missing.");
    if (!target.expectedChecksum || target.expectedChecksum !== current.checksum)
      throw new FrameworkError(
        "CHECKSUM_CONFLICT",
        "The proposed revision must name the current source checksum.",
      );
    if (object.createdAt.getTime() !== current.object.createdAt.getTime())
      throw new FrameworkError("IMMUTABLE_CREATED_AT", "A proposal cannot change creation time.");
    assertHistoricalArraysPreserved(current, object);
  }
  return { current, object, encoded: registry.encode(target.type, object) };
}

export async function applyTargetChange(
  facade: ObjectFacade,
  target: WorkflowTargetChange,
  requestId: string,
  payload: unknown,
  signal?: AbortSignal,
  claimToken?: string,
  validateOwner?: () => Promise<void>,
) {
  return mutateWorkflow(
    facade,
    {
      requestId,
      type: target.type,
      id: target.id.toLowerCase(),
      payload,
      ...(target.expectedChecksum === undefined
        ? {}
        : { expectedChecksum: target.expectedChecksum }),
      ...(claimToken === undefined ? {} : { claimToken }),
      change: async (current) => {
        // Supported writers share this lock, so a proposal edit cannot race this target's fresh authorization context.
        await validateOwner?.();
        if (target.mode === "revise" && !target.expectedChecksum)
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "Every applied revision requires its captured base checksum.",
          );
        if (target.mode === "create" && target.expectedChecksum !== undefined)
          throw new FrameworkError("VALIDATION_ERROR", "A create proposal has no base checksum.");
        if (target.mode === "create" && current !== null)
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "The publication target already exists without this operation's receipt.",
          );
        if (target.mode === "revise" && current === null)
          throw new FrameworkError("NOT_FOUND", "The publication revision target is missing.");
        const object = new ObjectRegistry(facade.definitions).decode(target.type, target.object);
        if (object.id !== target.id.toLowerCase())
          throw new FrameworkError(
            "IMMUTABLE_ID",
            "The proposed object must retain the canonical target identity.",
          );
        if (current !== null) assertHistoricalArraysPreserved(current, object);
        return { object, body: target.body };
      },
    },
    signal,
  );
}

export interface OwnerMutation {
  readonly ownerId: string;
  readonly requestId: string;
  readonly payload: unknown;
  readonly expectedChecksum?: string;
  readonly claimToken?: string;
  readonly change: (
    work: WorkItem,
    stored: StoredObject<WorkItem>,
  ) =>
    | { readonly object: WorkItem; readonly body?: string }
    | Promise<{ readonly object: WorkItem; readonly body?: string }>;
}

export async function mutateOwner(
  facade: ObjectFacade,
  request: OwnerMutation,
  signal?: AbortSignal,
) {
  return mutateWorkflow(
    facade,
    {
      requestId: request.requestId,
      type: "work_item",
      id: request.ownerId.toLowerCase(),
      payload: request.payload,
      ...(request.expectedChecksum === undefined
        ? {}
        : { expectedChecksum: request.expectedChecksum }),
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: async (current) => {
        const stored = requireWork(current);
        const changed = await request.change(stored.object, stored);
        return {
          object: { ...changed.object, updatedAt: new Date() },
          body: changed.body ?? stored.body,
        };
      },
    },
    signal,
  );
}

export interface PublicationWrite {
  readonly kind: "manifest" | "target" | "receipt" | "complete";
  readonly operationId: string;
  readonly targetId: string;
}
export interface PublicationExecutionOptions {
  /** Fault injection for local callers and tests; no MCP argument can execute a callback. */
  readonly afterWrite?: (write: PublicationWrite) => void | Promise<void>;
}

export async function reconcileReceipt(
  facade: ObjectFacade,
  receipt: WorkflowReceipt,
  signal?: AbortSignal,
) {
  try {
    const source = requireComplete(await facade.get(receipt.type, receipt.id, signal));
    return {
      type: receipt.type,
      id: receipt.id,
      receiptChecksum: receipt.checksum,
      currentChecksum: source.checksum,
      path: source.path,
      state:
        source.checksum === receipt.checksum
          ? ("published" as const)
          : ("changed-after-publication" as const),
    };
  } catch (error) {
    signal?.throwIfAborted();
    return {
      type: receipt.type,
      id: receipt.id,
      receiptChecksum: receipt.checksum,
      state: "unresolved" as const,
      diagnostic: errorFinding(error, receipt.type, receipt.id),
    };
  }
}

export async function scanWorkItems(facade: ObjectFacade, maxScan = 200, signal?: AbortSignal) {
  const page = await facade.list("work_item", { limit: maxScan, offset: 0 }, signal);
  const work: StoredObject<WorkItem>[] = [];
  const findings: WorkflowFinding[] = [];
  for (const source of page.objects) {
    try {
      work.push(completeWorkItem(source));
    } catch (error) {
      findings.push(errorFinding(error, "work_item", source.object.id));
    }
  }
  for (const issue of page.issues ?? [])
    findings.push({
      code: issue.code,
      message: `${issue.path}: ${issue.message}`.slice(0, 4000),
      repairOwner: { type: "work_item", id: "source-inventory" },
      category: "structural",
      severity: "warning",
    });
  const truncated =
    (page.continuation !== undefined && page.continuation !== null) ||
    (page.total !== null && page.total > page.objects.length);
  return {
    work,
    findings,
    observed: page.objects.length,
    complete: page.complete !== false && !truncated && findings.length === 0,
    truncated,
    continuation: truncated ? { offset: page.objects.length } : null,
  };
}

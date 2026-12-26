import { createHash } from "node:crypto";
import { isValidId } from "./base-schema.ts";
import { FrameworkError } from "./errors.ts";
import type { FileStore } from "./filesystem.ts";
import type { JournalRetention } from "./journal-retention.ts";
import type {
  MutationPhase,
  ObjectMutationReceipt,
  ObjectMutationRequest,
  ObjectMutationResult,
} from "./mutation-types.ts";
import type { StoredObject } from "./types.ts";
import { checksum } from "./vault/checksums.ts";
import { errorCode } from "./vault/confined-directory.ts";

/** Authoritative recovery records: never put this directory in the disposable index. */
export const MUTATION_JOURNAL_DIRECTORY = ".object-mcp-operations";
interface Journal {
  readonly version: 1;
  readonly state: "prepared" | "committed";
  readonly receipt: ObjectMutationReceipt;
  readonly path: string;
  readonly before: string | null;
  readonly after: string | null;
}
type CommittedMutationKind = "object_created" | "object_updated" | "object_deleted";

export function mutationFingerprint(value: unknown): string {
  const seen = new Set<object>();
  const stable = (input: unknown): unknown => {
    if (input === null || typeof input === "string" || typeof input === "boolean") return input;
    if (typeof input === "number" && Number.isFinite(input)) return input;
    if (input instanceof Date && Number.isFinite(input.getTime())) return input.toISOString();
    if (typeof input !== "object" || seen.has(input))
      throw new FrameworkError("VALIDATION", "Mutation payload must be finite, acyclic JSON.");
    if (
      (!Array.isArray(input) &&
        Object.getPrototypeOf(input) !== Object.prototype &&
        Object.getPrototypeOf(input) !== null) ||
      Object.getOwnPropertySymbols(input).length !== 0
    )
      throw new FrameworkError(
        "VALIDATION",
        "Mutation payload objects must be plain JSON records or valid dates, without symbol keys.",
      );
    seen.add(input);
    try {
      if (Array.isArray(input)) return input.map(stable);
      return Object.fromEntries(
        Object.entries(input)
          .filter(([, item]) => item !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, item]) => [key, stable(item)]),
      );
    } finally {
      seen.delete(input);
    }
  };
  return createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex");
}

const requestPath = (requestId: string) =>
  `${MUTATION_JOURNAL_DIRECTORY}/requests/${mutationFingerprint(requestId)}.json`;
const targetPath = (type: string, id: string) =>
  `${MUTATION_JOURNAL_DIRECTORY}/pending/${mutationFingerprint([type, id])}.md`;

async function optionalText(
  store: FileStore,
  relative: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    return await store.files.readText(relative, signal);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return null;
    throw error;
  }
}

function decodeJournal(store: FileStore, raw: string): Journal {
  let record: Journal;
  try {
    record = JSON.parse(raw) as Journal;
  } catch {
    throw new FrameworkError("RECOVERY_REQUIRED", "Mutation journal is not valid JSON.");
  }
  if (
    record?.version !== 1 ||
    !["prepared", "committed"].includes(record.state) ||
    !record.receipt ||
    typeof record.receipt.requestId !== "string" ||
    !record.receipt.requestId ||
    !/^[a-f0-9]{64}$/.test(record.receipt.payloadHash) ||
    !isValidId(record.receipt.id) ||
    typeof record.path !== "string" ||
    !(record.before === null || /^[a-f0-9]{64}$/.test(record.before)) ||
    !(record.after === null || typeof record.after === "string") ||
    !Number.isFinite(Date.parse(record.receipt.recordedAt))
  )
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Mutation journal has an invalid recovery contract.",
    );
  const definition = store.registry.get(record.receipt.type);
  if (!record.path.startsWith(`${definition.directory}/`) || !record.path.endsWith(".md"))
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Mutation journal target does not match its registered source directory.",
    );
  if (record.after !== null) {
    const document = store.parse(record.receipt.type, record.path, record.after);
    if (
      document.partial ||
      document.object.id !== record.receipt.id ||
      checksum(record.after) !== record.receipt.checksum
    )
      throw new FrameworkError("RECOVERY_REQUIRED", "Mutation journal source snapshot is invalid.");
  } else if (record.receipt.checksum !== null || record.before === null)
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Mutation journal deletion has an invalid revision.",
    );
  return record;
}

function response(store: FileStore, journal: Journal): ObjectMutationResult {
  const { receipt } = journal;
  if (journal.after === null)
    return { receipt, result: { type: receipt.type, id: receipt.id, deleted: true } };
  const document = store.parse(receipt.type, journal.path, journal.after);
  if (document.partial)
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Stored operation result no longer matches the registered schema.",
    );
  return {
    receipt,
    result: {
      type: document.type,
      object: document.object,
      body: document.body,
      path: document.path,
      checksum: document.checksum,
    },
  };
}

async function complete(
  store: FileStore,
  journal: Journal,
  raw: string,
  signal?: AbortSignal,
  observe?: (phase: MutationPhase) => Promise<void>,
  onCommitted?: (kind: CommittedMutationKind) => void,
): Promise<ObjectMutationResult> {
  const wasPrepared = journal.state === "prepared";
  const actual = await store.files.hash(journal.path, signal);
  if (journal.state === "prepared") {
    if (actual === journal.before) {
      if (journal.after === null) {
        if (journal.before === null)
          throw new FrameworkError("RECOVERY_REQUIRED", "Missing deletion baseline.");
        await store.files.delete(journal.path, journal.before, signal);
      } else
        await store.files.write(
          journal.path,
          journal.after,
          { expectedChecksum: journal.before },
          signal,
        );
      await observe?.("published");
    } else if (actual !== journal.receipt.checksum) {
      throw new FrameworkError(
        "RECOVERY_CONFLICT",
        "The source differs from both the prepared and published revisions. Preserve the journal and reconcile this external edit before retrying.",
        {
          type: journal.receipt.type,
          id: journal.receipt.id,
          requestId: journal.receipt.requestId,
        },
      );
    }
    const committed = { ...journal, state: "committed" as const };
    await store.files.write(
      requestPath(journal.receipt.requestId),
      JSON.stringify(committed),
      { expectedChecksum: checksum(raw) },
      signal,
    );
    journal = committed;
    await observe?.("receipted");
  }
  const pending = targetPath(journal.receipt.type, journal.receipt.id);
  const pointer = await optionalText(store, pending, signal);
  if (pointer !== null) {
    if (pointer !== journal.receipt.requestId)
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "Pending mutation identity differs from the recovery receipt.",
      );
    await store.files.delete(pending, checksum(pointer), signal);
  }
  if (wasPrepared && journal.before !== journal.receipt.checksum)
    onCommitted?.(
      journal.after === null
        ? "object_deleted"
        : journal.before === null
          ? "object_created"
          : "object_updated",
    );
  return response(store, journal);
}

/** Must run while holding the source process lock, including before legacy writes. */
export async function recoverPendingMutation(
  store: FileStore,
  type: string,
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  const pointer = await optionalText(store, targetPath(type, id), signal);
  if (pointer === null) return;
  const raw = await optionalText(store, requestPath(pointer), signal);
  if (raw === null)
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Pending mutation has lost its authoritative journal. Restore it before writing this source.",
    );
  const journal = decodeJournal(store, raw);
  if (
    journal.receipt.requestId !== pointer ||
    journal.receipt.type !== type ||
    journal.receipt.id !== id
  )
    throw new FrameworkError("RECOVERY_REQUIRED", "Pending mutation points at a different source.");
  await complete(store, journal, raw, signal);
}

/** Caller holds the process lock. A receipted write may still have a pending pointer. */
export async function pruneMutationJournal(
  store: FileStore,
  retention: JournalRetention,
  latest?: string,
): Promise<void> {
  if (!store.config.journalRetention?.enabled) return;
  if (latest !== undefined) {
    const pending = await store.files.readDirectory(`${MUTATION_JOURNAL_DIRECTORY}/pending`);
    if (pending.length) return;
  }
  await retention.prune(store.files, store.config.journalRetention, {
    directory: `${MUTATION_JOURNAL_DIRECTORY}/requests`,
    filename: /^[a-f0-9]{64}\.json$/,
    ...(latest === undefined ? {} : { latest: requestPath(latest) }),
    recordedAt: (path, raw) => {
      const { state, receipt } = decodeJournal(store, raw);
      if (state === "committed" && requestPath(receipt.requestId) === path)
        return receipt.recordedAt;
    },
  });
}

/** Settle publication intent before startup maintenance can rename its source path. */
export async function recoverPendingMutations(
  store: FileStore,
  signal?: AbortSignal,
): Promise<void> {
  const scan = await store.files.walk(`${MUTATION_JOURNAL_DIRECTORY}/pending`, signal);
  if (!scan.complete || scan.issues.length)
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Pending operation records cannot be fully read. Recover source journals before maintenance.",
      { issues: scan.issues },
    );
  for (const pointer of scan.files) {
    const raw = await optionalText(store, requestPath(pointer.raw), signal);
    if (raw === null)
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "A pending operation has lost its authoritative journal.",
      );
    const journal = decodeJournal(store, raw);
    if (
      journal.receipt.requestId !== pointer.raw ||
      targetPath(journal.receipt.type, journal.receipt.id) !== pointer.path
    )
      throw new FrameworkError(
        "RECOVERY_REQUIRED",
        "A pending operation does not match its target identity.",
      );
    await complete(store, journal, raw, signal);
  }
}

/** Caller holds FileStore.withProcessLock. A prepared record is recoverable across process failure. */
export async function executeMutation(
  store: FileStore,
  request: ObjectMutationRequest,
  signal?: AbortSignal,
  observe?: (phase: MutationPhase) => Promise<void>,
  onCommitted?: (kind: CommittedMutationKind) => void,
): Promise<ObjectMutationResult> {
  if (
    typeof request.requestId !== "string" ||
    !request.requestId.trim() ||
    request.requestId.length > 200 ||
    !isValidId(request.id)
  )
    throw new FrameworkError(
      "VALIDATION",
      "Supply a nonblank requestId of at most 200 characters and a portable lowercase object id.",
    );
  const definition = store.registry.get(request.type);
  for (const item of store.registry.definitions)
    if (
      item.directory === MUTATION_JOURNAL_DIRECTORY ||
      item.directory.startsWith(`${MUTATION_JOURNAL_DIRECTORY}/`)
    )
      throw new FrameworkError(
        "CONFIG",
        "A registered object directory overlaps the authoritative operation journal.",
      );
  const payloadHash = mutationFingerprint({
    type: request.type,
    id: request.id,
    expectedChecksum: request.expectedChecksum,
    payload: request.payload,
  });
  const journalPath = requestPath(request.requestId);
  const saved = await optionalText(store, journalPath, signal);
  if (saved !== null) {
    const journal = decodeJournal(store, saved);
    if (
      journal.receipt.requestId !== request.requestId ||
      journal.receipt.payloadHash !== payloadHash
    )
      throw new FrameworkError(
        "IDEMPOTENCY_CONFLICT",
        "This requestId already belongs to different mutation content.",
      );
    if (journal.state === "committed") return response(store, journal);
    await store.files.ensureDirectory(`${MUTATION_JOURNAL_DIRECTORY}/pending`);
    const pendingPath = targetPath(request.type, request.id);
    const pending = await optionalText(store, pendingPath, signal);
    if (pending !== null && pending !== request.requestId)
      await recoverPendingMutation(store, request.type, request.id, signal);
    if ((await optionalText(store, pendingPath, signal)) === null)
      await store.files.write(pendingPath, request.requestId, { expectedChecksum: null }, signal);
    return complete(store, journal, saved, signal, observe, onCommitted);
  }
  await recoverPendingMutation(store, request.type, request.id, signal);
  let current: StoredObject | null = null;
  try {
    const read = await store.getForMutation(request.type, request.id, signal);
    if (read.partial)
      throw new FrameworkError("SOURCE_CONFLICT", "Repair the partial source before mutation.");
    current = {
      type: read.type,
      object: read.object,
      body: read.body,
      path: read.path,
      checksum: read.checksum,
    };
  } catch (error) {
    if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
  }
  if (
    request.expectedChecksum !== undefined &&
    request.expectedChecksum !== (current?.checksum ?? null)
  )
    throw new FrameworkError("CHECKSUM_CONFLICT", "The source revision has changed.", {
      actualChecksum: current?.checksum ?? null,
    });
  const change = await request.change(current);
  const relative = current?.path ?? `${definition.directory}/${request.id}.md`;
  let after: string | null = null;
  if (!("delete" in change)) {
    const serialized = store.serialize(request.type, change.object, change.body);
    if (serialized.object.id !== request.id)
      throw new FrameworkError("IMMUTABLE_ID", "A mutation cannot change object identity.");
    if (current && serialized.object.createdAt.getTime() !== current.object.createdAt.getTime())
      throw new FrameworkError("IMMUTABLE_CREATED_AT", "A mutation cannot change createdAt.");
    if (!current) {
      const scan = await store.scan(request.type, signal);
      if (!scan.complete || scan.issues.length)
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "Repair invalid or ambiguous sources before creating an identity.",
          { issues: scan.issues },
        );
    }
    after = serialized.raw;
  } else if (!current) throw new FrameworkError("NOT_FOUND", "Cannot delete a missing source.");
  const receipt: ObjectMutationReceipt = {
    requestId: request.requestId,
    payloadHash,
    type: request.type,
    id: request.id,
    checksum: after === null ? null : checksum(after),
    recordedAt: new Date().toISOString(),
  };
  const journal: Journal = {
    version: 1,
    state: "prepared",
    receipt,
    path: relative,
    before: current?.checksum ?? null,
    after,
  };
  const raw = JSON.stringify(journal);
  if (Buffer.byteLength(raw) > store.config.sync.maxFileBytes)
    throw new FrameworkError(
      "VALIDATION",
      "The source snapshot and receipt exceed the configured journal record byte limit.",
    );
  await store.files.ensureDirectory(`${MUTATION_JOURNAL_DIRECTORY}/requests`);
  await store.files.ensureDirectory(`${MUTATION_JOURNAL_DIRECTORY}/pending`);
  await store.files.write(journalPath, raw, { expectedChecksum: null }, signal);
  await store.files.write(
    targetPath(request.type, request.id),
    request.requestId,
    { expectedChecksum: null },
    signal,
  );
  await observe?.("prepared");
  return complete(store, journal, raw, signal, observe, onCommitted);
}

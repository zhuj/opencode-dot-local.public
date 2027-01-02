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
  ObjectWriteReceipt,
  ObjectWriteReceiptRequest,
} from "./mutation-types.ts";
import type { StoredObject } from "./types.ts";
import { checksum } from "./vault/checksums.ts";
import { errorCode, pathComponents } from "./vault/confined-directory.ts";
import { MUTATION_JOURNAL_DIRECTORY } from "./vault/confined-filesystem.ts";

export { MUTATION_JOURNAL_DIRECTORY };

const JOURNAL_REQUESTS_DIRECTORY = `${MUTATION_JOURNAL_DIRECTORY}/requests`;
const JOURNAL_PENDING_DIRECTORY = `${MUTATION_JOURNAL_DIRECTORY}/pending`;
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
  `${JOURNAL_REQUESTS_DIRECTORY}/${mutationFingerprint(requestId)}.json`;
const targetPath = (type: string, id: string) =>
  `${JOURNAL_PENDING_DIRECTORY}/${mutationFingerprint([type, id])}.md`;

function validRequestId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
}

function recoveryRequired(message: string): FrameworkError {
  return new FrameworkError("RECOVERY_REQUIRED", message);
}

async function optionalText(
  store: FileStore,
  relative: string,
  signal?: AbortSignal,
): Promise<string | null> {
  return (await store.files.readNativeMutationRecord(relative, signal))?.raw ?? null;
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
    !validRequestId(record.receipt.requestId) ||
    typeof record.receipt.type !== "string" ||
    typeof record.receipt.payloadHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(record.receipt.payloadHash) ||
    typeof record.receipt.id !== "string" ||
    !isValidId(record.receipt.id) ||
    typeof record.path !== "string" ||
    !(
      record.before === null ||
      (typeof record.before === "string" && /^[a-f0-9]{64}$/.test(record.before))
    ) ||
    !(record.after === null || typeof record.after === "string") ||
    typeof record.receipt.recordedAt !== "string" ||
    !Number.isFinite(Date.parse(record.receipt.recordedAt)) ||
    new Date(record.receipt.recordedAt).toISOString() !== record.receipt.recordedAt
  )
    throw new FrameworkError(
      "RECOVERY_REQUIRED",
      "Mutation journal has an invalid recovery contract.",
    );
  const definition = store.registry.get(record.receipt.type);
  pathComponents(record.path);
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

/** Admit only trusted existing ancestors of the native receipt directory. */
export function hasMutationReceiptScope(store: FileStore): Promise<boolean> {
  return store.files.hasTrustedDirectoryScope(JOURNAL_REQUESTS_DIRECTORY);
}

/** Read exactly one committed journal entry without consulting or repairing the source. */
export async function readMutationReceipt(
  store: FileStore,
  { requestId, type, id }: ObjectWriteReceiptRequest,
  signal?: AbortSignal,
): Promise<ObjectWriteReceipt | null> {
  signal?.throwIfAborted();
  if (
    typeof requestId !== "string" ||
    !requestId.trim() ||
    requestId.length > 200 ||
    !isValidId(id) ||
    !store.registry.definitions.some((definition) => definition.name === type)
  )
    return null;

  try {
    const path = requestPath(requestId);
    const pending = targetPath(type, id);
    const record = await store.files.readNativeMutationRecord(path, signal, true);
    if (!record) return null;
    const journal = decodeJournal(store, record.raw);
    const { receipt } = journal;
    if (
      journal.state !== "committed" ||
      receipt.requestId !== requestId ||
      receipt.type !== type ||
      receipt.id !== id
    )
      return null;
    const pointer = await store.files.readNativeMutationRecord(pending, signal, true);
    if (pointer) {
      if (!validRequestId(pointer.raw) || pointer.raw === requestId) return null;
      // Another operation may legitimately be in flight on this historical receipt's source.
      const other = await store.files.readNativeMutationRecord(
        requestPath(pointer.raw),
        signal,
        true,
      );
      if (!other || !matchesTarget(decodeJournal(store, other.raw), pointer.raw, pending))
        return null;
    }
    const current = await store.files.readNativeMutationRecord(path, signal, true);
    const currentPointer = await store.files.readNativeMutationRecord(pending, signal, true);
    if (
      current?.raw !== record.raw ||
      current.revision !== record.revision ||
      currentPointer?.raw !== pointer?.raw ||
      currentPointer?.revision !== pointer?.revision
    )
      return null;
    return { requestId, type, id, checksum: receipt.checksum, recordedAt: receipt.recordedAt };
  } catch (error) {
    signal?.throwIfAborted();
    if (errorCode(error) === "ENOENT" || error instanceof FrameworkError) return null;
    throw new FrameworkError(
      "RECEIPT_UNAVAILABLE",
      "The write receipt could not be verified.",
      {},
      { cause: error },
    );
  }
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

function matchesTarget(journal: Journal, requestId: string, pending: string): boolean {
  const { receipt } = journal;
  return receipt.requestId === requestId && targetPath(receipt.type, receipt.id) === pending;
}

async function readCurrent(
  store: FileStore,
  type: string,
  id: string,
  signal?: AbortSignal,
): Promise<StoredObject | null> {
  try {
    const current = await store.getForMutation(type, id, signal);
    if (current.partial)
      throw new FrameworkError("SOURCE_CONFLICT", "Repair the partial source before mutation.");
    return {
      type: current.type,
      object: current.object,
      body: current.body,
      path: current.path,
      checksum: current.checksum,
    };
  } catch (error) {
    if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
    return null;
  }
}

function sourceConflict(journal: Journal): FrameworkError {
  const { type, id, requestId } = journal.receipt;
  return new FrameworkError(
    "RECOVERY_CONFLICT",
    "The current source identity or revision does not match the operation journal. Preserve the journal and reconcile the source before retrying.",
    { type, id, requestId },
  );
}

async function confirmIntent(
  store: FileStore,
  journal: Journal,
  raw: string,
  pending: string,
  signal?: AbortSignal,
): Promise<() => Promise<void>> {
  const { requestId } = journal.receipt;
  const receipt = requestPath(requestId);
  const beforeRequest = await store.files.readNativeMutationRecord(receipt, signal);
  const beforePointer = await store.files.readNativeMutationRecord(pending, signal);
  if (beforeRequest?.raw !== raw || beforePointer?.raw !== requestId)
    throw recoveryRequired(
      "The exact native request and its matching pending pointer are required.",
    );
  const verify = async () => {
    const request = await store.files.readNativeMutationRecord(receipt, signal);
    const pointer = await store.files.readNativeMutationRecord(pending, signal);
    if (
      request?.raw !== raw ||
      request.revision !== beforeRequest.revision ||
      pointer?.raw !== requestId ||
      pointer.revision !== beforePointer.revision
    )
      throw recoveryRequired("Native recovery intent changed during confirmation.");
  };
  await store.files.confirmRecoveryDurability(receipt, checksum(raw), signal);
  await store.files.confirmRecoveryDurability(pending, checksum(requestId), signal);
  await verify();
  return verify;
}

async function finishReceipt(
  store: FileStore,
  journal: Journal,
  raw: string,
  signal?: AbortSignal,
  options: {
    readonly observe?: ((phase: MutationPhase) => Promise<void>) | undefined;
    readonly historicalReplay?: true;
  } = {},
): Promise<"settled" | "successor-pending"> {
  const { requestId, type, id } = journal.receipt;
  const receipt = requestPath(requestId);
  const pending = targetPath(type, id);
  const before = await store.files.readNativeMutationRecord(receipt, signal);
  if (before?.raw !== raw) throw recoveryRequired("The committed receipt changed before cleanup.");
  await store.files.confirmRecoveryDurability(receipt, checksum(raw), signal);
  await options.observe?.("receipted");
  const verifyReceipt = async () => {
    const current = await store.files.readNativeMutationRecord(receipt, signal);
    if (current?.raw !== raw || current.revision !== before.revision)
      throw recoveryRequired("The committed receipt identity changed during cleanup.");
  };
  try {
    const pointer = await store.files.readNativeMutationRecord(pending, signal);
    if (pointer && pointer.raw !== requestId) {
      if (!options.historicalReplay)
        throw recoveryRequired("Pending mutation identity differs from the committed receipt.");
      const successor = await loadPending(store, pending, pointer.raw, signal);
      // A prepared or visibly committed successor can own the slot. Verify its evidence
      // without confirming its durability or settling it.
      const current = await store.files.readNativeMutationRecord(requestPath(pointer.raw), signal);
      const currentPointer = await store.files.readNativeMutationRecord(pending, signal);
      if (
        current?.raw !== successor.raw ||
        current.revision !== successor.revision ||
        currentPointer?.raw !== pointer.raw ||
        currentPointer.revision !== pointer.revision
      )
        throw recoveryRequired(
          "The pending successor's evidence changed during historical replay.",
        );
      await verifyReceipt();
      return "successor-pending";
    }
    await verifyReceipt();
    if (pointer) await store.files.delete(pending, checksum(pointer.raw), signal);
    await store.files.confirmRecoveryDurability(pending, null, signal);
    await verifyReceipt();
    return "settled";
  } catch (error) {
    const uncertain =
      error instanceof FrameworkError &&
      (error.code === "PUBLISH_UNCONFIRMED" || error.details.durabilityUnconfirmed === true);
    throw new FrameworkError(
      uncertain ? "PUBLISH_UNCONFIRMED" : "RECOVERY_REQUIRED",
      "The source and receipt are committed, but pending cleanup is unconfirmed. Retry only the same request.",
      { requestId, receiptCommitted: true, cleanupConfirmed: false },
      { cause: uncertain && error instanceof Error ? (error.cause ?? error) : error },
    );
  }
}

async function complete(
  store: FileStore,
  journal: Journal,
  raw: string,
  signal?: AbortSignal,
  observe?: (phase: MutationPhase) => Promise<void>,
  onCommitted?: (kind: CommittedMutationKind) => void,
): Promise<ObjectMutationResult> {
  if (journal.state === "committed") {
    await finishReceipt(store, journal, raw, signal);
    return response(store, journal);
  }
  const { type, id, requestId, checksum: after } = journal.receipt;
  const pending = targetPath(type, id);
  const verifyIntent = await confirmIntent(store, journal, raw, pending, signal);
  const current = await readCurrent(store, type, id, signal);
  const actual = await store.files.hash(journal.path, signal);
  if ((current?.checksum ?? null) !== actual || (current && current.path !== journal.path))
    throw sourceConflict(journal);
  if (actual !== after) {
    if (actual !== journal.before) throw sourceConflict(journal);
    await verifyIntent();
    if (journal.after === null) {
      if (journal.before === null) throw recoveryRequired("Missing deletion baseline.");
      await store.files.delete(journal.path, journal.before, signal);
    } else
      await store.files.write(
        journal.path,
        journal.after,
        { expectedChecksum: journal.before },
        signal,
      );
    await observe?.("published");
  }
  await store.files.confirmRecoveryDurability(journal.path, after, signal);
  await verifyIntent();
  const committed = { ...journal, state: "committed" as const };
  const committedRaw = JSON.stringify(committed);
  await store.files.write(
    requestPath(requestId),
    committedRaw,
    { expectedChecksum: checksum(raw) },
    signal,
  );
  await finishReceipt(store, committed, committedRaw, signal, { observe });
  if (journal.before !== after)
    onCommitted?.(
      after === null
        ? "object_deleted"
        : journal.before === null
          ? "object_created"
          : "object_updated",
    );
  return response(store, committed);
}

async function loadPending(
  store: FileStore,
  pending: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<{ journal: Journal; raw: string; revision: string }> {
  if (!validRequestId(requestId)) throw recoveryRequired("Native pending pointer is malformed.");
  const record = await store.files.readNativeMutationRecord(requestPath(requestId), signal);
  if (!record) throw recoveryRequired("Pending mutation has lost its authoritative request.");
  const journal = decodeJournal(store, record.raw);
  if (!matchesTarget(journal, requestId, pending))
    throw recoveryRequired("Pending operation does not match its target identity.");
  return { journal, ...record };
}

/** Must run while holding the source process lock, including before legacy writes. */
export async function recoverPendingMutation(
  store: FileStore,
  type: string,
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  store.assertNativeMutationLock();
  const pending = targetPath(type, id);
  const pointer = await optionalText(store, pending, signal);
  if (pointer === null) {
    await store.files.confirmRecoveryDurability(pending, null, signal);
    return;
  }
  const { journal, raw } = await loadPending(store, pending, pointer, signal);
  await complete(store, journal, raw, signal);
}

async function pendingPaths(store: FileStore): Promise<string[]> {
  const entries = await store.files.listNativeMutationPointers();
  return entries.map((entry) => {
    if (!entry.isFile() || !/^[a-f0-9]{64}\.md$/.test(entry.name))
      throw recoveryRequired("Native pending inventory contains an unrecognized entry.");
    return `${JOURNAL_PENDING_DIRECTORY}/${entry.name}`;
  });
}

/** Caller holds the process lock. Do not prune until the empty pending inventory is durable. */
export async function pruneMutationJournal(
  store: FileStore,
  retention: JournalRetention,
  latest?: string,
): Promise<void> {
  if (!store.config.journalRetention?.enabled) return;
  store.assertNativeMutationLock();
  if ((await pendingPaths(store)).length) return;
  await store.files.confirmNativeMutationPendingEmpty();
  await retention.prune(store.files, store.config.journalRetention, {
    directory: JOURNAL_REQUESTS_DIRECTORY,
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
  store.assertNativeMutationLock();
  const records = [];
  for (const pending of await pendingPaths(store)) {
    const pointer = await optionalText(store, pending, signal);
    if (pointer === null)
      throw recoveryRequired("Native pending inventory changed during recovery.");
    records.push(await loadPending(store, pending, pointer, signal));
  }
  for (const { journal, raw } of records) await complete(store, journal, raw, signal);
  await store.files.confirmNativeMutationPendingEmpty(signal);
}

/** Caller holds FileStore.withProcessLock. A prepared record is recoverable across process failure. */
export async function executeMutation(
  store: FileStore,
  request: ObjectMutationRequest,
  signal?: AbortSignal,
  observe?: (phase: MutationPhase) => Promise<void>,
  onCommitted?: (kind: CommittedMutationKind) => void,
  onHistoricalReplayWithSuccessor?: () => void,
): Promise<ObjectMutationResult> {
  store.assertNativeMutationLock();
  if (!validRequestId(request.requestId) || !isValidId(request.id))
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
      journal.receipt.type !== request.type ||
      journal.receipt.id !== request.id ||
      journal.receipt.payloadHash !== payloadHash
    )
      throw new FrameworkError(
        "IDEMPOTENCY_CONFLICT",
        "This requestId already belongs to different mutation content.",
      );
    if (journal.state === "committed") {
      const outcome = await finishReceipt(store, journal, saved, signal, {
        historicalReplay: true,
      });
      if (outcome === "successor-pending") onHistoricalReplayWithSuccessor?.();
      return response(store, journal);
    }
    const pending = targetPath(request.type, request.id);
    const pointer = await optionalText(store, pending, signal);
    if (pointer !== null && pointer !== request.requestId)
      throw recoveryRequired("A different request already owns this pending target.");
    if (pointer === null) {
      // A request file alone is not replay authority. Rerun admission before arming it.
      const current = await readCurrent(store, request.type, request.id, signal);
      const relative = current?.path ?? `${definition.directory}/${request.id}.md`;
      if ((current?.checksum ?? null) !== journal.before || relative !== journal.path)
        throw sourceConflict(journal);
      const after = await prepareAfterImage(store, request, current, signal);
      if (after !== journal.after) throw sourceConflict(journal);
      const rechecked = await readCurrent(store, request.type, request.id, signal);
      if (
        (rechecked?.checksum ?? null) !== journal.before ||
        (rechecked && rechecked.path !== relative)
      )
        throw sourceConflict(journal);
      await store.files.confirmRecoveryDurability(relative, journal.before, signal);
      await store.files.confirmRecoveryDurability(journalPath, checksum(saved), signal);
      await store.files.confirmRecoveryDurability(pending, null, signal);
      await store.files.ensureDirectory(JOURNAL_PENDING_DIRECTORY);
      await store.files.write(pending, request.requestId, { expectedChecksum: null }, signal);
    }
    return complete(store, journal, saved, signal, observe, onCommitted);
  }
  await recoverPendingMutation(store, request.type, request.id, signal);
  const current = await readCurrent(store, request.type, request.id, signal);
  const relative = current?.path ?? `${definition.directory}/${request.id}.md`;
  const after = await prepareAfterImage(store, request, current, signal);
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
  await store.files.ensureDirectory(JOURNAL_REQUESTS_DIRECTORY);
  await store.files.ensureDirectory(JOURNAL_PENDING_DIRECTORY);
  await store.files.write(journalPath, raw, { expectedChecksum: null }, signal);
  await store.files.confirmRecoveryDurability(journalPath, checksum(raw), signal);
  await store.files.write(
    targetPath(request.type, request.id),
    request.requestId,
    { expectedChecksum: null },
    signal,
  );
  await observe?.("prepared");
  return complete(store, journal, raw, signal, observe, onCommitted);
}

async function prepareAfterImage(
  store: FileStore,
  request: ObjectMutationRequest,
  current: StoredObject | null,
  signal?: AbortSignal,
): Promise<string | null> {
  if (
    request.expectedChecksum !== undefined &&
    request.expectedChecksum !== (current?.checksum ?? null)
  )
    throw new FrameworkError("CHECKSUM_CONFLICT", "The source revision has changed.", {
      actualChecksum: current?.checksum ?? null,
    });
  const change = await request.change(current);
  if ("delete" in change) {
    if (!current) throw new FrameworkError("NOT_FOUND", "Cannot delete a missing source.");
    return null;
  }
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
  return serialized.raw;
}

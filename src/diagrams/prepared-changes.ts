import { randomUUID } from "node:crypto";
import { z } from "zod";
import { mutationFingerprint } from "../lib/mutations.ts";
import {
  type ChangeSet,
  type Diagnostic,
  DomainError,
  type ModelSnapshot,
  type PreparedChange,
  type PreparedChangeDetails,
  type PreparedChangeOptions,
  type PreparedChangePreview,
  type PreparedChangeReadOptions,
  type PreparedChangeReceipt,
  type PreparedChangeSummary,
  type Profile,
} from "./contracts.js";
import { parseChangeSet } from "./domain.js";

export const PREPARED_CHANGE_MAX_BYTES = 1024 * 1024;
export const PREPARED_CHANGE_MAX_ENTRIES = 128;
export const PREPARED_CHANGE_CACHE_BYTES = 16 * 1024 * 1024;
export const PREPARED_CHANGE_DEFAULT_TTL_MS = 60 * 60 * 1000;
const defaultBudget = 16 * 1024;
const maximumBudget = 128 * 1024;
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const date = z.string().refine((value) => Number.isFinite(Date.parse(value)));
const id = z.string().min(1).max(256);
const summarySchema = z
  .object({
    operationCount: z.number().int().min(1).max(256),
    operationKinds: z
      .array(z.object({ kind: z.string().max(100), count: z.number().int().min(1) }).strict())
      .max(256),
    totalChanges: z.number().int().min(0),
    changes: z
      .array(
        z
          .object({
            kind: z.enum(["entity", "relationship", "view", "flexCardType"]),
            action: z.enum(["create", "update", "delete"]),
            id,
            label: z.string().max(200).optional(),
            fields: z.array(z.string().max(200)).max(32).optional(),
          })
          .strict(),
      )
      .max(256),
    omittedChanges: z.number().int().min(0),
  })
  .strict();
const preparedSchema = z
  .object({
    id: z.string().uuid(),
    workspaceId: digest,
    modelId: id,
    expectedRevision: revision,
    expectedChecksum: digest,
    proposedRevision: revision,
    proposedChecksum: digest,
    operationsDigest: digest,
    validationDigest: digest,
    createdAt: date,
    expiresAt: date,
    summary: summarySchema,
  })
  .strict();
const receiptSchema = z
  .object({
    requestId: z.string().min(1).max(200),
    payloadHash: digest,
    changeSetId: z.string().uuid(),
    workspaceId: digest,
    modelId: id,
    operationsDigest: digest,
    validationDigest: digest,
    baseRevision: revision,
    baseChecksum: digest,
    revision,
    checksum: digest,
    recordedAt: date,
    source: z.literal("committed"),
    viewIds: z.array(id).max(32).optional(),
    omittedViewIds: z.number().int().min(0).max(256).optional(),
  })
  .strict();

export interface StoredPreparedChange {
  version: 1;
  changeSet: PreparedChange;
  change: ChangeSet;
  queryContext?: { now: number };
}
export const preparedDigest = mutationFingerprint;
/** Bump the operation contract when interpretation changes without a schema/profile change. */
export const preparedValidationDigest = (profile: Profile): string =>
  preparedDigest({ contract: "diagram-operations-2-jq", profile });
const queryContextSchema = z.object({ now: z.number().finite() }).strict();
const operationInputDigest = (change: ChangeSet, context?: { now: number }): string =>
  preparedDigest(context ? { operations: change.operations, context } : change.operations);
const byteLength = (value: unknown): number => Buffer.byteLength(JSON.stringify(value));

export function preparedBudget(value?: number): number {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 1))
    throw new DomainError("INVALID_PAGE", "The byte budget must be a positive integer.", [], 400);
  return Math.max(4096, Math.min(maximumBudget, value ?? defaultBudget));
}
export function assertPreparedId(value: string): void {
  if (!z.string().uuid().safeParse(value).success)
    throw new DomainError(
      "PREPARED_CHANGE_NOT_FOUND",
      "The prepared change does not exist.",
      [],
      404,
    );
}
export function assertRequestId(value: string): void {
  if (
    typeof value !== "string" ||
    !value.length ||
    value.length > 200 ||
    /[\x00-\x1f\x7f]/u.test(value)
  )
    throw new DomainError(
      "INVALID_REQUEST_ID",
      "Request IDs must contain 1 to 200 printable characters.",
      [],
      400,
    );
}
export function preparedRequestHash(
  workspaceId: string,
  modelId: string,
  changeSetId: string,
): string {
  return preparedDigest({ operation: "diagram-apply-prepared", workspaceId, modelId, changeSetId });
}

function summarize(
  before: ModelSnapshot,
  after: ModelSnapshot,
  change: ChangeSet,
): PreparedChangeSummary {
  const operationKinds = new Map<string, number>();
  for (const operation of change.operations)
    operationKinds.set(operation.kind, (operationKinds.get(operation.kind) ?? 0) + 1);
  const changes: PreparedChangeSummary["changes"] = [];
  let totalChanges = 0;
  for (const [collection, kind] of [
    ["entities", "entity"],
    ["relationships", "relationship"],
    ["views", "view"],
    ["flexCardTypes", "flexCardType"],
  ] as const) {
    const previous = before.document[collection] ?? {},
      next = after.document[collection] ?? {};
    for (const key of [...new Set([...Object.keys(previous), ...Object.keys(next)])].sort()) {
      const oldValue = previous[key],
        newValue = next[key];
      if (oldValue && newValue && preparedDigest(oldValue) === preparedDigest(newValue)) continue;
      totalChanges++;
      if (changes.length >= 256) continue;
      const value = newValue ?? oldValue;
      const label = "label" in value ? value.label : "name" in value ? value.name : undefined;
      const fields =
        oldValue && newValue
          ? [...new Set([...Object.keys(oldValue), ...Object.keys(newValue)])]
              .filter(
                (field) =>
                  preparedDigest(
                    (oldValue as unknown as Record<string, unknown>)[field] ?? null,
                  ) !==
                  preparedDigest((newValue as unknown as Record<string, unknown>)[field] ?? null),
              )
              .slice(0, 32)
              .map((field) => field.slice(0, 200))
          : undefined;
      changes.push({
        kind,
        action: !oldValue ? "create" : !newValue ? "delete" : "update",
        id: key,
        ...(typeof label === "string" ? { label: label.slice(0, 200) } : {}),
        ...(fields ? { fields } : {}),
      });
    }
  }
  if (
    preparedDigest(before.document.allLayout ?? null) !==
    preparedDigest(after.document.allLayout ?? null)
  ) {
    totalChanges++;
    if (changes.length < 256)
      changes.push({ kind: "view", action: "update", id: "@all", fields: ["layout"] });
  }
  return {
    operationCount: change.operations.length,
    operationKinds: [...operationKinds].map(([kind, count]) => ({ kind, count })),
    totalChanges,
    changes,
    omittedChanges: totalChanges - changes.length,
  };
}
function shrinkSummary(changeSet: PreparedChange): boolean {
  if (!changeSet.summary.changes.length) return false;
  changeSet.summary.changes.pop();
  changeSet.summary.omittedChanges++;
  return true;
}

export function makePreparedChange(
  workspaceId: string,
  modelId: string,
  before: ModelSnapshot,
  after: ModelSnapshot,
  change: ChangeSet,
  profile: Profile,
  options: PreparedChangeOptions = {},
): StoredPreparedChange {
  if (!change.operations.length || change.operations.length > 256)
    throw new DomainError(
      "PREPARED_CHANGE_LIMIT",
      "Prepared changes support 1 to 256 operations.",
      [],
      413,
    );
  const ttl = options.ttlMs ?? PREPARED_CHANGE_DEFAULT_TTL_MS;
  if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > 24 * 60 * 60 * 1000)
    throw new DomainError(
      "PREPARED_CHANGE_LIMIT",
      "Prepared change lifetime must be from 1 millisecond to 24 hours.",
      [],
      400,
    );
  const now = Date.now();
  const changeSet: PreparedChange = {
    id: randomUUID(),
    workspaceId,
    modelId,
    expectedRevision: before.document.revision,
    expectedChecksum: before.checksum,
    proposedRevision: after.document.revision,
    proposedChecksum: after.checksum,
    operationsDigest: operationInputDigest(change, options.queryContext),
    validationDigest: preparedValidationDigest(profile),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl).toISOString(),
    summary: summarize(before, after, change),
  };
  while (
    byteLength(changeSet) > preparedBudget(options.maxBytes) - 1024 &&
    shrinkSummary(changeSet)
  ) {
    /* Keep omissions explicit. */
  }
  const record: StoredPreparedChange = {
    version: 1,
    changeSet,
    change: structuredClone(change),
    ...(options.queryContext
      ? { queryContext: queryContextSchema.parse(options.queryContext) }
      : {}),
  };
  if (byteLength(record) > PREPARED_CHANGE_MAX_BYTES)
    throw new DomainError(
      "PREPARED_CHANGE_LIMIT",
      "The prepared intent exceeds the 1 MiB storage limit.",
      [],
      413,
    );
  return record;
}

export function parsePreparedChange(raw: string): StoredPreparedChange {
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1) throw new Error();
    const changeSet = preparedSchema.parse(value.changeSet);
    const change = parseChangeSet(value.change);
    const queryContext =
      value.queryContext === undefined ? undefined : queryContextSchema.parse(value.queryContext);
    if (
      change.expectedRevision !== changeSet.expectedRevision ||
      change.expectedChecksum !== changeSet.expectedChecksum ||
      operationInputDigest(change, queryContext) !== changeSet.operationsDigest ||
      change.operations.length !== changeSet.summary.operationCount ||
      changeSet.summary.totalChanges !==
        changeSet.summary.changes.length + changeSet.summary.omittedChanges ||
      changeSet.proposedRevision !== changeSet.expectedRevision + 1 ||
      Date.parse(changeSet.expiresAt) <= Date.parse(changeSet.createdAt)
    )
      throw new Error();
    return { version: 1, changeSet, change, ...(queryContext ? { queryContext } : {}) };
  } catch {
    throw new DomainError(
      "PREPARED_CHANGE_CORRUPT",
      "The prepared intent is invalid. Prepare and review a new change.",
      [],
      409,
    );
  }
}
export function parsePreparedReceipt(value: unknown): PreparedChangeReceipt {
  const parsed = receiptSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.revision !== parsed.data.baseRevision + 1 ||
    (parsed.data.viewIds && new Set(parsed.data.viewIds).size !== parsed.data.viewIds.length) ||
    parsed.data.payloadHash !==
      preparedRequestHash(parsed.data.workspaceId, parsed.data.modelId, parsed.data.changeSetId)
  )
    throw new DomainError(
      "SOURCE_RECOVERY_CORRUPT",
      "The prepared-change receipt is invalid and was retained.",
      [],
      409,
    );
  assertRequestId(parsed.data.requestId);
  return parsed.data;
}
export function preparedPreview(
  diagnostics: Diagnostic[],
  valid: boolean,
  record?: StoredPreparedChange,
  maxBytes?: number,
): PreparedChangePreview {
  const result: PreparedChangePreview = {
    valid,
    diagnostics: diagnostics.slice(0, 100).map((entry) => ({
      ...entry,
      message: entry.message.slice(0, 400),
      elementIds: entry.elementIds.slice(0, 16).map((id) => id.slice(0, 256)),
    })),
    omittedDiagnostics: Math.max(0, diagnostics.length - 100),
    ...(record ? { changeSet: structuredClone(record.changeSet) } : {}),
  };
  const budget = preparedBudget(maxBytes);
  while (byteLength(result) > budget) {
    if (result.changeSet && shrinkSummary(result.changeSet)) continue;
    if (result.diagnostics.length) {
      result.diagnostics.pop();
      result.omittedDiagnostics++;
      continue;
    }
    break;
  }
  return result;
}
export function preparedDetails(
  record: StoredPreparedChange,
  options: PreparedChangeReadOptions = {},
): PreparedChangeDetails {
  const budget = preparedBudget(options.maxBytes);
  const result: PreparedChangeDetails = { changeSet: structuredClone(record.changeSet) };
  if (options.includeOperations) {
    const offset = options.offset ?? 0,
      limit = options.limit ?? 10;
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 256
    )
      throw new DomainError(
        "INVALID_PAGE",
        "Use a nonnegative offset and a limit from 1 to 256.",
        [],
        400,
      );
    result.operations = [];
    result.page = { offset, total: record.change.operations.length, nextOffset: null };
    for (
      let index = offset;
      index < Math.min(record.change.operations.length, offset + limit);
      index++
    ) {
      result.operations.push(structuredClone(record.change.operations[index]));
      while (byteLength(result) > budget - 128 && shrinkSummary(result.changeSet)) {
        /* Reserve paging metadata and prefer explicit requested operations. */
      }
      if (byteLength(result) > budget - 128) {
        result.operations.pop();
        if (!result.operations.length)
          result.page.oversizedOperation = {
            index,
            bytes: byteLength(record.change.operations[index]),
          };
        break;
      }
    }
    const next = offset + result.operations.length;
    result.page.nextOffset =
      !result.page.oversizedOperation && next < result.page.total ? next : null;
  }
  while (byteLength(result) > budget && shrinkSummary(result.changeSet)) {
    /* Bound default metadata reads too. */
  }
  return result;
}

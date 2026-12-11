import { FrameworkError } from "../errors.ts";
import { objectKey, type ScanResult } from "../filesystem.ts";
import { isObjectHidden, projectObjectVisibility } from "../object-visibility.ts";
import { BoundedSnapshotStore, type SnapshotMetadata } from "../snapshot-pages.ts";
import type {
  ObjectListObservation,
  ObjectListOptions,
  ObjectListPagination,
  ObjectListResult,
  ReadObject,
  SyncIssue,
} from "../types.ts";
import { LIST_LIMIT_DEFAULT, LIST_LIMIT_MAX } from "../types.ts";
import { publicObject } from "./result.ts";

const SEMANTIC_ISSUES = new Set(["FRONTMATTER", "YAML", "VALIDATION"]);
const NON_OMISSION_ISSUES = new Set([...SEMANTIC_ISSUES, "DUPLICATE_ID"]);

export function hasSourceOmission(scan: ScanResult): boolean {
  return scan.issues.some((issue) => !NON_OMISSION_ISSUES.has(issue.code));
}

export const SOURCE_LIST_PAGINATION: ObjectListPagination = Object.freeze({
  mode: "snapshot-cursor",
  ttlMs: 120_000,
  maxSnapshots: 2,
  maxSerializedBytes: 64 * 1024 * 1024,
  maxObjects: 50_000,
});

interface ListSnapshot {
  readonly objects: readonly ReadObject[];
  readonly complete: boolean;
  readonly issues: readonly SyncIssue[];
  readonly limit: number;
  readonly includeBody?: boolean;
}

function validateOptions(options: ObjectListOptions) {
  const limit = options.limit ?? LIST_LIMIT_DEFAULT;
  const offset = options.offset ?? 0;
  const visibility = options.visibility ?? "active";
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > LIST_LIMIT_MAX ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  )
    throw new FrameworkError(
      "VALIDATION",
      `List limit must be 1..${LIST_LIMIT_MAX} and offset must be nonnegative integers.`,
    );
  if (
    options.cursorScope !== undefined &&
    (typeof options.cursorScope !== "string" || options.cursorScope.length > 2048)
  )
    throw new FrameworkError(
      "VALIDATION",
      "The list query scope must be a string of at most 2048 characters.",
    );
  if (
    options.cursor !== undefined &&
    (typeof options.cursor !== "string" || options.cursor.length > 160)
  )
    throw new FrameworkError("INVALID_CURSOR", "The continuation cursor is malformed.");
  if (visibility !== "active" && visibility !== "hidden")
    throw new FrameworkError("VALIDATION", "List visibility must be active or hidden.");
  return { limit, offset, visibility };
}

function snapshot(
  scan: ScanResult,
  {
    limit,
    visibility,
    includeBody,
  }: Pick<ObjectListOptions, "visibility" | "includeBody"> & {
    readonly limit: number;
  },
): ListSnapshot {
  scan = projectObjectVisibility(scan, visibility).scan;
  const objects = [...scan.documents]
    .sort((left, right) => left.object.id.localeCompare(right.object.id))
    .map(publicObject);
  return {
    objects,
    issues: scan.issues,
    complete: scan.complete && scan.conflictedKeys.length === 0 && !hasSourceOmission(scan),
    limit,
    ...(includeBody === undefined ? {} : { includeBody }),
  };
}

function project(value: ListSnapshot, offset: number, limit: number): ObjectListResult {
  const observedCount = value.objects.length;
  const objects = value.objects.slice(offset, offset + limit);
  const continuation = offset + limit < observedCount ? { offset: offset + limit } : null;
  if (!value.complete) {
    return {
      objects,
      complete: false,
      total: null,
      observedCount,
      issues: value.issues,
      continuation,
    };
  }
  return {
    objects,
    total: observedCount,
    complete: true,
    observedCount,
    issues: value.issues,
    continuation,
  };
}

export function listSource(scan: ScanResult, options: ObjectListOptions = {}): ObjectListResult {
  const { limit, offset, visibility } = validateOptions(options);
  if (options.cursor !== undefined)
    throw new FrameworkError(
      "UNSUPPORTED_CAPABILITY",
      "This projection cannot resolve a continuation cursor.",
    );
  return project(snapshot(scan, { limit, visibility }), offset, limit);
}

function snapshotVisibilityChanged(): FrameworkError {
  return new FrameworkError(
    "SNAPSHOT_UNAVAILABLE",
    "The continuation snapshot's lifecycle visibility cannot be confirmed. Start a fresh list without a cursor.",
    { restartRequired: true },
  );
}

function assertSnapshotVisibility(
  value: Readonly<ListSnapshot>,
  current: ScanResult,
  visibility: NonNullable<ObjectListOptions["visibility"]>,
): void {
  if (!current.complete || hasSourceOmission(current)) throw snapshotVisibilityChanged();
  const oppositeKeys = new Set<string>();
  const oppositePaths = new Set<string>();
  const currentKeys = new Set<string>();
  for (const document of [...current.documents, ...(current.conflictedDocuments ?? [])]) {
    currentKeys.add(document.key);
    if (isObjectHidden(document.object) === (visibility === "hidden")) continue;
    oppositeKeys.add(document.key);
    oppositePaths.add(document.path);
  }
  for (const { type, object, path } of value.objects) {
    const key = objectKey(type, object.id);
    if (
      oppositeKeys.has(key) ||
      oppositePaths.has(path) ||
      (visibility === "hidden" && !currentKeys.has(key))
    )
      throw snapshotVisibilityChanged();
  }
}

/** Continue a retained observation only after checking current lifecycle visibility. */
export class SourceListPager {
  readonly capabilities = SOURCE_LIST_PAGINATION;
  private readonly snapshots = new BoundedSnapshotStore<ListSnapshot>({
    ttlMs: SOURCE_LIST_PAGINATION.ttlMs,
    maxSnapshots: SOURCE_LIST_PAGINATION.maxSnapshots,
    maxSerializedBytes: SOURCE_LIST_PAGINATION.maxSerializedBytes,
    maxItems: SOURCE_LIST_PAGINATION.maxObjects,
  });

  async list(
    type: string,
    options: ObjectListOptions,
    scan: (signal?: AbortSignal) => Promise<ScanResult>,
    signal?: AbortSignal,
  ): Promise<ObjectListResult> {
    signal?.throwIfAborted();
    const { limit, offset, visibility } = validateOptions(options);
    const scope = JSON.stringify([type, visibility, options.cursorScope ?? ""]);
    if (options.cursor !== undefined) {
      // Validate the cursor and caller options before doing source I/O. Read again
      // after the scan because the snapshot may expire or be evicted while awaiting it.
      this.snapshots.read(
        options.cursor,
        scope,
        (value, position) => {
          if (options.offset !== undefined && options.offset !== position)
            throw new FrameworkError(
              "CURSOR_MISMATCH",
              "The supplied offset does not match the continuation cursor.",
            );
          if (options.limit !== undefined && options.limit !== value.limit)
            throw new FrameworkError(
              "CURSOR_MISMATCH",
              "Keep the original page limit when continuing a snapshot.",
            );
        },
        signal,
      );
      const current = await scan(signal);
      return this.snapshots.read(
        options.cursor,
        scope,
        (value, position, metadata) => {
          assertSnapshotVisibility(value, current, visibility);
          return this.page(
            value,
            position,
            value.limit,
            {
              observedAt: metadata.observedAt,
              consistency: "non-transactional-source-observation",
              reused: true,
              retention: "retained",
              snapshotId: metadata.id,
              expiresAt: metadata.expiresAt,
            },
            metadata,
          );
        },
        signal,
      );
    }

    const scanned = await scan(signal);
    signal?.throwIfAborted();
    const observedAt = new Date().toISOString();
    const value = snapshot(scanned, {
      limit,
      visibility,
      ...(options.includeBody === undefined ? {} : { includeBody: options.includeBody }),
    });
    let observation: ObjectListObservation = {
      observedAt,
      consistency: "non-transactional-source-observation",
      reused: false,
      retention: "not-needed",
    };
    let metadata: SnapshotMetadata | undefined;
    if (offset + limit < value.objects.length) {
      let bytes = 0;
      if (value.objects.length <= SOURCE_LIST_PAGINATION.maxObjects) {
        // Stop accounting as soon as retention is impossible; do not serialize one giant array.
        bytes = Buffer.byteLength(JSON.stringify(value.issues), "utf8") + 128;
        for (const object of value.objects) {
          signal?.throwIfAborted();
          bytes += Buffer.byteLength(JSON.stringify(object), "utf8") + 1;
          if (bytes > SOURCE_LIST_PAGINATION.maxSerializedBytes) break;
        }
      }
      const retained = this.snapshots.retain(
        scope,
        value,
        { items: value.objects.length, serializedBytes: bytes, observedAt },
        signal,
      );
      if (retained.retained) {
        metadata = retained.metadata;
        observation = {
          ...observation,
          retention: "retained",
          snapshotId: metadata.id,
          expiresAt: metadata.expiresAt,
        };
      } else observation = { ...observation, retention: retained.reason };
    }
    return this.page(value, offset, limit, observation, metadata);
  }

  clear(): void {
    this.snapshots.clear();
  }

  private page(
    value: ListSnapshot,
    offset: number,
    limit: number,
    observation: ObjectListObservation,
    metadata?: SnapshotMetadata,
  ): ObjectListResult {
    const result = project(value, offset, limit);
    return {
      ...result,
      page: { offset, limit, hasMore: result.continuation !== null },
      observation: {
        ...observation,
        ...(value.includeBody === undefined ? {} : { includeBody: value.includeBody }),
      },
      continuation: result.continuation
        ? {
            ...result.continuation,
            ...(metadata
              ? { cursor: this.snapshots.cursor(metadata, result.continuation.offset) }
              : {}),
          }
        : null,
    };
  }
}

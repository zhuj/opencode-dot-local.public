import { createHash } from "node:crypto";
import { DomainError } from "../contracts.js";
import type { Database, SqlValue } from "./native.js";
import type { SourceList, SourceObject, SourceReadOptions } from "./storage-contracts.js";

const stateTable = "studio_native_read_state";
const objectsTable = "studio_native_read_objects";
const identityIndex = "studio_native_read_identity";
const visibleIndex = "studio_native_read_visible";
export const nativeReadIndexSqlNames = [
  stateTable,
  objectsTable,
  identityIndex,
  visibleIndex,
] as const;
const version = 1;
const digestPattern = /^[a-f0-9]{64}$/;
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const hash = (value: string): string => createHash("sha256").update(value).digest("hex");

export interface NativeReadSnapshot {
  readonly modelId: string;
  readonly objects: readonly SourceObject[];
  /** Native-only exact byte hashes keyed by the same opaque paths as SourceObject.path. */
  readonly fingerprints: ReadonlyMap<string, string>;
  readonly observedAt: string;
  readonly complete: boolean;
  /** Omitted means every observed object is visible; legacy direct reads include hidden objects. */
  readonly visiblePaths?: ReadonlySet<string>;
}

export interface NativeReadStatus {
  readonly modelId: string;
  readonly generation: number;
  readonly sourceFingerprint: string;
  readonly sourceCount: number;
  readonly visibleCount: number;
  readonly observedAt: string;
  readonly complete: boolean;
}

export interface NativeReadPublishResult extends NativeReadStatus {
  readonly changed: boolean;
  /** Captured while the publication still holds its SQLite write transaction. */
  readonly observationToken: string;
}
export interface NativeReadListOptions extends SourceReadOptions {
  readonly type?: string;
  readonly text?: string;
  readonly limit?: number;
  readonly offset?: number;
  readonly includeHidden?: boolean;
}

interface StateRow {
  id: number;
  version: number;
  model_id: string;
  generation: number;
  source_fingerprint: string;
  source_count: number;
  visible_count: number;
  observed_at: string;
  complete: number;
  fingerprints?: string;
}
interface ObjectRow {
  source_key: string;
  object_type: string;
  object_id: string;
  path: string;
  checksum: string;
  visible: number;
  payload: string;
  payload_hash: string;
  search_text: string;
}

function invalidProjection(): never {
  throw new DomainError(
    "native_read_projection",
    "The native source read projection requires reconciliation.",
    [],
    503,
  );
}
function invalidInput(): never {
  throw new DomainError(
    "native_read_input",
    "The native source observation is invalid; its previous projection was retained.",
    [],
    422,
  );
}
function canonical(value: unknown): string {
  const result = JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => compare(a, b)))
      : item,
  );
  if (result === undefined) invalidInput();
  return result;
}
function validObject(value: unknown): value is SourceObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const source = value as SourceObject;
  return (
    [source.type, source.id, source.entityId, source.path].every(
      (item) => typeof item === "string" && item.length > 0,
    ) &&
    typeof source.body === "string" &&
    typeof source.partial === "boolean" &&
    typeof source.checksum === "string" &&
    digestPattern.test(source.checksum) &&
    source.object !== null &&
    typeof source.object === "object" &&
    !Array.isArray(source.object) &&
    (source.issues === undefined ||
      (Array.isArray(source.issues) &&
        source.issues.every(
          (issue) => issue && typeof issue.code === "string" && typeof issue.message === "string",
        )))
  );
}
const keyFor = (source: Pick<SourceObject, "type" | "path">): string =>
  JSON.stringify([source.type, source.path]);
const statusFor = (row: StateRow): NativeReadStatus => ({
  modelId: row.model_id,
  generation: row.generation,
  sourceFingerprint: row.source_fingerprint,
  sourceCount: row.source_count,
  visibleCount: row.visible_count,
  observedAt: row.observed_at,
  complete: row.complete === 1,
});

/**
 * An independent SQLite source projection. Its publication can succeed even
 * when diagram validation/capacity fails, without advancing the graph generation.
 * The host owns the connection and authoritative source acquisition.
 */
export class NativeReadIndex {
  constructor(
    private readonly database: Database,
    private readonly modelId?: string,
  ) {}

  initialize(): void {
    this.database.raw
      .transaction(() => {
        this.database.raw.exec(`
        CREATE TABLE IF NOT EXISTS ${stateTable} (
          id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, model_id TEXT NOT NULL,
          generation INTEGER NOT NULL, source_fingerprint TEXT NOT NULL, source_count INTEGER NOT NULL,
          visible_count INTEGER NOT NULL, observed_at TEXT NOT NULL, complete INTEGER NOT NULL,
          fingerprints TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ${objectsTable} (
          source_key TEXT PRIMARY KEY, object_type TEXT NOT NULL, object_id TEXT NOT NULL,
          path TEXT NOT NULL, checksum TEXT NOT NULL, visible INTEGER NOT NULL,
          payload TEXT NOT NULL, payload_hash TEXT NOT NULL, search_text TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ${identityIndex} ON ${objectsTable} (object_type, object_id);
        CREATE INDEX IF NOT EXISTS ${visibleIndex} ON ${objectsTable} (visible, object_type, object_id, path);
      `);
        this.state();
      })
      .immediate();
  }

  private state(withFingerprints = false): StateRow | undefined {
    const row = this.database.raw
      .prepare(`SELECT id, version, model_id, generation, source_fingerprint,
      source_count, visible_count, observed_at, complete${withFingerprints ? ", fingerprints" : ""}
      FROM ${stateTable} WHERE id = 1`)
      .get() as StateRow | undefined;
    if (!row) return;
    if (
      row.version !== version ||
      !row.model_id ||
      !Number.isSafeInteger(row.generation) ||
      row.generation < 1 ||
      !digestPattern.test(row.source_fingerprint) ||
      !Number.isSafeInteger(row.source_count) ||
      row.source_count < 0 ||
      !Number.isSafeInteger(row.visible_count) ||
      row.visible_count < 0 ||
      row.visible_count > row.source_count ||
      ![0, 1].includes(row.complete) ||
      !Number.isFinite(Date.parse(row.observed_at))
    )
      invalidProjection();
    if (this.modelId !== undefined && row.model_id !== this.modelId)
      throw new DomainError(
        "native_read_model",
        "The native source cache belongs to another model.",
        [],
        409,
      );
    return row;
  }

  private requireState(): StateRow {
    const state = this.state();
    if (!state)
      throw new DomainError(
        "SOURCE_PROJECTION_PENDING",
        "The native source read projection is not available yet.",
        [],
        503,
      );
    return state;
  }

  private fingerprints(row: StateRow): Map<string, string> {
    let value: unknown;
    try {
      value = JSON.parse(row.fingerprints ?? "");
    } catch {
      invalidProjection();
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) invalidProjection();
    const entries = Object.entries(value);
    if (
      entries.some(
        ([key, digest]) => !key || typeof digest !== "string" || !digestPattern.test(digest),
      )
    )
      invalidProjection();
    return new Map(entries as [string, string][]);
  }

  status(): NativeReadStatus | undefined {
    const row = this.state();
    return row && statusFor(row);
  }

  /**
   * Short-lived reuse guard for an already published, freshly verified read set.
   * Generation alone misses raw repairs/corruption and changes by SQLite peers.
   * This token never establishes source freshness; the caller still scans files.
   */
  observationToken(): string | undefined {
    return this.database.raw
      .transaction(() => {
        const row = this.state();
        if (!row) return;
        return this.tokenFor(row.generation, row.source_fingerprint);
      })
      .deferred();
  }

  private tokenFor(generation: number, sourceFingerprint: string): string {
    const { data_version: peerVersion } = this.database.raw
      .prepare("PRAGMA data_version")
      .get() as { data_version: number };
    const { schema_version: schemaVersion } = this.database.raw
      .prepare("PRAGMA schema_version")
      .get() as { schema_version: number };
    const { changes } = this.database.raw.prepare("SELECT total_changes() AS changes").get() as {
      changes: number;
    };
    return JSON.stringify([peerVersion, schemaVersion, changes, generation, sourceFingerprint]);
  }

  publishedSources():
    | { generation: number; fingerprints: ReadonlyMap<string, string>; complete: boolean }
    | undefined {
    return this.database.raw
      .transaction(() => {
        const row = this.state(true);
        return (
          row && {
            generation: row.generation,
            fingerprints: this.fingerprints(row),
            complete: row.complete === 1,
          }
        );
      })
      .deferred();
  }

  publish(
    snapshot: NativeReadSnapshot,
    options: { expectedGeneration?: number } = {},
  ): NativeReadPublishResult {
    if (!snapshot.modelId || (this.modelId !== undefined && this.modelId !== snapshot.modelId))
      throw new DomainError(
        "native_read_model",
        "The native source observation belongs to another model.",
        [],
        409,
      );
    if (
      typeof snapshot.complete !== "boolean" ||
      !Number.isFinite(Date.parse(snapshot.observedAt)) ||
      [...snapshot.fingerprints].some(([key, digest]) => !key || !digestPattern.test(digest))
    )
      invalidInput();
    const observedRows = new Map<string, ObjectRow>();
    try {
      for (const source of snapshot.objects) {
        if (!validObject(source) || snapshot.fingerprints.get(source.path) !== source.checksum)
          invalidInput();
        const sourceKey = keyFor(source);
        if (observedRows.has(sourceKey)) invalidInput();
        const payload = canonical(source);
        observedRows.set(sourceKey, {
          source_key: sourceKey,
          object_type: source.type,
          object_id: source.id,
          path: source.path,
          checksum: source.checksum,
          visible:
            snapshot.visiblePaths === undefined || snapshot.visiblePaths.has(source.path) ? 1 : 0,
          payload,
          payload_hash: hash(payload),
          search_text: canonical(source.object).toLocaleLowerCase(),
        });
      }
    } catch (error) {
      if (error instanceof DomainError) throw error;
      invalidInput();
    }
    return this.database.raw
      .transaction(() => {
        const state = this.state(true);
        if (state && state.model_id !== snapshot.modelId)
          throw new DomainError(
            "native_read_model",
            "The native source cache belongs to another model.",
            [],
            409,
          );
        if (
          options.expectedGeneration !== undefined &&
          options.expectedGeneration !== (state?.generation ?? 0)
        )
          throw new DomainError(
            "native_read_generation",
            "The native source projection changed before publication.",
            [],
            409,
          );
        const rows = new Map<string, ObjectRow>();
        if (!snapshot.complete) {
          for (const row of this.database.raw
            .prepare(`SELECT * FROM ${objectsTable}`)
            .all() as ObjectRow[])
            rows.set(row.source_key, row);
        }
        for (const [key, row] of observedRows) rows.set(key, row);
        const fingerprints =
          snapshot.complete || !state ? new Map<string, string>() : this.fingerprints(state);
        for (const [key, digest] of snapshot.fingerprints) fingerprints.set(key, digest);
        const ordered = [...rows.values()].sort((a, b) => compare(a.source_key, b.source_key));
        const sourceFingerprint = hash(
          canonical({
            modelId: snapshot.modelId,
            complete: snapshot.complete,
            rows: ordered.map((row) => [row.source_key, row.payload_hash, row.visible]),
            fingerprints: [...fingerprints].sort(([a], [b]) => compare(a, b)),
          }),
        );
        let changedRows = 0;
        const upsert = this.database.raw.prepare(`INSERT INTO ${objectsTable}
        (source_key, object_type, object_id, path, checksum, visible, payload, payload_hash, search_text)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(source_key) DO UPDATE SET object_type=excluded.object_type, object_id=excluded.object_id,
          path=excluded.path, checksum=excluded.checksum, visible=excluded.visible, payload=excluded.payload,
          payload_hash=excluded.payload_hash, search_text=excluded.search_text
        WHERE object_type IS NOT excluded.object_type OR object_id IS NOT excluded.object_id OR path IS NOT excluded.path
          OR checksum IS NOT excluded.checksum OR visible IS NOT excluded.visible OR payload IS NOT excluded.payload
          OR payload_hash IS NOT excluded.payload_hash OR search_text IS NOT excluded.search_text`);
        for (const row of observedRows.values())
          changedRows += Number(
            upsert.run(
              row.source_key,
              row.object_type,
              row.object_id,
              row.path,
              row.checksum,
              row.visible,
              row.payload,
              row.payload_hash,
              row.search_text,
            ).changes,
          );
        if (snapshot.complete) {
          const remove = this.database.raw.prepare(
            `DELETE FROM ${objectsTable} WHERE source_key = ?`,
          );
          for (const row of this.database.raw
            .prepare(`SELECT source_key FROM ${objectsTable}`)
            .all() as { source_key: string }[])
            if (!rows.has(row.source_key))
              changedRows += Number(remove.run(row.source_key).changes);
        }
        const visibleCount = ordered.reduce((total, row) => total + Number(row.visible === 1), 0);
        const serializedFingerprints = canonical(Object.fromEntries(fingerprints));
        const changed =
          !state ||
          state.source_fingerprint !== sourceFingerprint ||
          changedRows > 0 ||
          state.fingerprints !== serializedFingerprints ||
          state.source_count !== rows.size ||
          state.visible_count !== visibleCount;
        const generation = (state?.generation ?? 0) + Number(changed);
        this.database.raw
          .prepare(`INSERT INTO ${stateTable}
        (id, version, model_id, generation, source_fingerprint, source_count, visible_count, observed_at, complete, fingerprints)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET version=excluded.version, model_id=excluded.model_id, generation=excluded.generation,
          source_fingerprint=excluded.source_fingerprint, source_count=excluded.source_count, visible_count=excluded.visible_count,
          observed_at=excluded.observed_at, complete=excluded.complete, fingerprints=excluded.fingerprints`)
          .run(
            version,
            snapshot.modelId,
            generation,
            sourceFingerprint,
            rows.size,
            visibleCount,
            snapshot.observedAt,
            Number(snapshot.complete),
            serializedFingerprints,
          );
        return {
          changed,
          modelId: snapshot.modelId,
          generation,
          sourceFingerprint,
          sourceCount: rows.size,
          visibleCount,
          observedAt: snapshot.observedAt,
          complete: snapshot.complete,
          observationToken: this.tokenFor(generation, sourceFingerprint),
        };
      })
      .immediate();
  }

  private decode(row: ObjectRow): SourceObject {
    let source: unknown;
    try {
      source = JSON.parse(row.payload);
    } catch {
      invalidProjection();
    }
    if (
      !validObject(source) ||
      keyFor(source) !== row.source_key ||
      source.type !== row.object_type ||
      source.id !== row.object_id ||
      source.path !== row.path ||
      source.checksum !== row.checksum ||
      hash(row.payload) !== row.payload_hash
    )
      invalidProjection();
    return source;
  }

  private requireReadState(options: SourceReadOptions): StateRow {
    const state = this.requireState();
    if (options.nativeRead === "complete-visible" && state.complete !== 1)
      throw new DomainError(
        "NATIVE_PROJECTION_INCOMPLETE",
        "Reconcile the mounted native source inventory before retrying the read.",
        [],
        503,
      );
    return state;
  }

  read(type: string, id: string, options: SourceReadOptions = {}): SourceObject {
    return this.database.raw
      .transaction(() => {
        this.requireReadState(options);
        const rows = this.database.raw
          .prepare(`SELECT * FROM ${objectsTable} WHERE object_type = ? AND object_id = ? LIMIT 2`)
          .all(type, id.toLowerCase()) as ObjectRow[];
        const row = rows[0];
        if (
          !row ||
          (options.nativeRead === "complete-visible" && rows.every((item) => item.visible !== 1))
        )
          throw new DomainError(
            "NOT_FOUND",
            "The source object is not present in the current native projection.",
            [],
            404,
          );
        if (rows.length > 1)
          throw new DomainError(
            "DUPLICATE_ID",
            "Multiple source files claim this object identity.",
            [],
            409,
          );
        return this.decode(row);
      })
      .deferred();
  }

  all(options: SourceReadOptions & { includeHidden?: boolean } = {}): SourceObject[] {
    return this.database.raw
      .transaction(() => {
        this.requireReadState(options);
        const includeHidden = options.includeHidden && options.nativeRead !== "complete-visible";
        return (
          this.database.raw
            .prepare(`SELECT * FROM ${objectsTable}${includeHidden ? "" : " WHERE visible = 1"}
        ORDER BY object_type, object_id, path`)
            .all() as ObjectRow[]
        ).map((row) => this.decode(row));
      })
      .deferred();
  }

  list(options: NativeReadListOptions = {}): SourceList {
    const limit = options.limit ?? 50,
      offset = options.offset ?? 0;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100_000
    )
      throw new DomainError(
        "INVALID_PAGE",
        "Use a limit from 1 to 200 and a nonnegative offset.",
        [],
        400,
      );
    const includeHidden = options.includeHidden && options.nativeRead !== "complete-visible";
    const conditions: string[] = includeHidden ? [] : ["visible = 1"];
    const values: SqlValue[] = [];
    if (options.type) {
      conditions.push("object_type = ?");
      values.push(options.type);
    }
    if (options.text) {
      conditions.push("instr(search_text, ?) > 0");
      values.push(options.text.toLocaleLowerCase());
    }
    const where = conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
    return this.database.raw
      .transaction(() => {
        const state = this.requireReadState(options);
        const { total } = this.database.raw
          .prepare(`SELECT count(*) AS total FROM ${objectsTable}${where}`)
          .get(...values) as { total: number };
        const objects = (
          this.database.raw
            .prepare(
              `SELECT * FROM ${objectsTable}${where} ORDER BY object_type, object_id, path LIMIT ? OFFSET ?`,
            )
            .all(...values, limit, offset) as ObjectRow[]
        ).map((row) => this.decode(row));
        return {
          objects,
          total,
          limit,
          offset,
          observationToken: this.tokenFor(state.generation, state.source_fingerprint),
        };
      })
      .deferred();
  }
}

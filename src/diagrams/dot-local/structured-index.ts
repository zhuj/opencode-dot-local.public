import { createHash, randomUUID } from "node:crypto";
import { setTimeout as yieldTurn } from "node:timers/promises";
import { z } from "zod";
import type { NativeSourceDefinition } from "../../app/source-catalog.ts";
import {
  type Diagnostic,
  DomainError,
  type ModelDocument,
  type ModelSnapshot,
  type Profile,
  type Scalar,
  type ViewSourceRetention,
} from "../contracts.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { isDotLocalSourceType } from "./catalog.js";
import {
  Database,
  type DatabaseConfig,
  Filter,
  quoteIdentifier,
  type SqlValue,
  Table,
  type WhereFilter,
} from "./native.js";
import {
  NativeReadIndex,
  type NativeReadListOptions,
  type NativeReadSnapshot,
  nativeReadIndexSqlNames,
} from "./native-read-index.js";
import type { SourceObject, SourceReadOptions } from "./storage-contracts.js";
import {
  baseTables,
  createSourceObjectCatalog,
  diagramTables,
  nestedValue,
  projectFields,
  type StructuredIndexColumn,
  type StructuredIndexRow,
  type StructuredIndexTable,
  sha256,
  sqliteColumn,
  stateTable,
} from "./tables/structured-schema.js";

export type {
  StructuredIndexColumn,
  StructuredIndexRow,
  StructuredIndexTable,
} from "./tables/structured-schema.js";

export interface StructuredIndexSource {
  path: string;
  checksum: string;
  kind: "entity" | "relationship" | "view" | "config" | "dot-local" | "annotation";
  objectType?: string;
  objectId?: string;
  /** Semantic diagram entity ID when a dot-local source also appears as an entity. */
  entityId?: string;
  /** Encoded source JSON supplied by the authoritative file reader. */
  data?: Record<string, unknown>;
  body?: string;
}

export interface StructuredIndexSnapshot {
  document: ModelDocument;
  profile: Profile;
  sourceFingerprint: string;
  sources: readonly StructuredIndexSource[];
  issues?: readonly Diagnostic[];
  /** Prepared source bytes may be published independently while their file commit is running. */
  pendingSourceWrite?: boolean;
  /** Exact input digests, including native files excluded from the visible graph. */
  sourceFingerprints?: ReadonlyMap<string, string>;
  readProjection?: {
    retainedViews: Record<string, ViewSourceRetention>;
    sourceObjects: readonly SourceObject[];
    sourceObservedAt: string;
  };
}

export interface StructuredReadProjection {
  snapshot: ModelSnapshot;
  profile: Profile;
  retainedViews: Record<string, ViewSourceRetention>;
  sourceObjects: SourceObject[];
  sourceObservedAt: string;
  generation: number;
  issues: Diagnostic[];
  pendingSourceWrite: boolean;
}

export interface PublishedSourceManifest {
  generation: number;
  fingerprints: ReadonlyMap<string, string>;
  pendingSourceWrite: boolean;
}

export interface StructuredIndexStatus {
  generation: number;
  sourceFingerprint: string | null;
  modelId: string | null;
  revision: number | null;
  nodeCount: number;
  edgeCount: number;
  sourceCount: number;
}

export type StructuredIndexFilterOperator =
  | "eq"
  | "neq"
  | "in"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  | "isNull"
  | "isNotNull";
export interface StructuredIndexPredicate {
  field: string;
  op: StructuredIndexFilterOperator;
  value?: Scalar | readonly Scalar[];
  /** Nested segments of a JSON column. Numeric segments index arrays. */
  path?: readonly (string | number)[];
}

export interface StructuredIndexQuery {
  table: string;
  columns?: readonly string[];
  where?: readonly StructuredIndexPredicate[];
  limit?: number;
  offset?: number;
}

export interface StructuredIndexQueryResult {
  table: string;
  columns: string[];
  rows: StructuredIndexRow[];
  limit: number;
  offset: number;
  status: StructuredIndexStatus;
}

export interface StructuredIndexOptions extends Omit<DatabaseConfig, "driver" | "busyTimeoutMs"> {
  driver?: DatabaseConfig["driver"];
  modelId?: string;
  sourceDefinitions?: readonly NativeSourceDefinition[];
  busyTimeoutMs?: number;
}

interface StateRow extends StructuredIndexRow {
  id: number;
  version: number;
  generation: number;
  source_fingerprint: string;
  shape_fingerprint: string;
  issue_fingerprint: string;
  model_id: string;
  revision: number;
  node_count: number;
  edge_count: number;
  source_count: number;
  dynamic_tables: unknown;
}

interface ReadProjectionRow extends StructuredIndexRow {
  id: number;
  version: number;
  generation: number;
  epoch: string | null;
  model_id: string;
  revision: number;
  source_fingerprint: string;
  content_hash: string;
  payload: string;
  fingerprints: Record<string, string>;
  observed_at: string;
  pending_source_write: boolean;
}

interface PublishedQueryTables {
  epoch: string;
  generation: number;
  shape: string;
  dataVersion: number;
  /** Digests only, bounded by the existing base/dynamic table catalog. */
  fingerprints: ReadonlyMap<string, string>;
  /** Primary keys and digests of rows from this connection's last atomic publication. */
  rows: ReadonlyMap<string, ReadonlyMap<string, PublishedRow>>;
}

interface PublishedRow {
  key: ReturnType<ProjectionTable["keyOf"]>;
  fingerprint: string;
}

/** An opaque, single-use capability; the owned snapshot and rows remain private to this index. */
export interface PreparedStructuredPublication {
  readonly kind: "prepared-studio-publication";
}
interface ProjectionHeader {
  snapshot: StructuredIndexSnapshot;
  diagrams: StructuredIndexTable[];
  dynamic: StructuredIndexTable[];
  shape: string;
  issues: string;
  payload: string;
  fingerprints: Record<string, string>;
  encodedFingerprints: string;
  contentHash: string;
}
interface PreparedProjection extends ProjectionHeader {
  rows: Map<string, StructuredIndexRow[]>;
  tableFingerprints: Map<string, string>;
  rowFingerprints: Map<string, ReadonlyMap<string, PublishedRow>>;
}

// Private serving payload preserves the complete wire representation, including
// view sources, cards, annotations and all native encoded fields/body. Normalized
// query tables remain useful independently and commit in this same transaction.
const readProjectionTable: StructuredIndexTable = {
  name: "studio_read_model",
  kind: "sources",
  primaryKey: ["id"],
  columns: [
    { name: "id", kind: "integer", required: true },
    { name: "version", kind: "integer", required: true },
    { name: "generation", kind: "integer", required: true },
    // Nullable only for additive migration; publication always assigns an epoch.
    { name: "epoch", kind: "text" },
    { name: "model_id", kind: "text", required: true },
    { name: "revision", kind: "integer", required: true },
    { name: "source_fingerprint", kind: "text", required: true },
    { name: "content_hash", kind: "text", required: true },
    { name: "payload", kind: "text", required: true },
    { name: "fingerprints", kind: "json", required: true },
    { name: "observed_at", kind: "text", required: true },
    { name: "pending_source_write", kind: "boolean", required: true },
  ],
};
const readProjectionVersion = 1;
const validProjectionEpoch = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);

const schemaVersion = 1;
const emptyStatus: StructuredIndexStatus = {
  generation: 0,
  sourceFingerprint: null,
  modelId: null,
  revision: null,
  nodeCount: 0,
  edgeCount: 0,
  sourceCount: 0,
};
const maxLimit = 500;
const maxOffset = 100_000;
const maxPageBytes = 8 * 1024 * 1024;
const identifier = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,95}$/);
const publicTableNames = new Set(baseTables.map((table) => table.name));
const scalar = z.union([z.string().max(4096), z.number().finite(), z.boolean(), z.null()]);
const nestedSegment = z.union([
  z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/),
  z.number().int().nonnegative().max(100_000),
]);
const querySchema = z
  .object({
    table: identifier,
    columns: z
      .array(identifier)
      .min(1)
      .max(128)
      .refine((names) => new Set(names).size === names.length)
      .optional(),
    where: z
      .array(
        z
          .object({
            field: identifier,
            op: z.enum([
              "eq",
              "neq",
              "in",
              "gt",
              "gte",
              "lt",
              "lte",
              "contains",
              "isNull",
              "isNotNull",
            ]),
            value: z.union([scalar, z.array(scalar).max(32)]).optional(),
            path: z.array(nestedSegment).min(1).max(12).optional(),
          })
          .strict(),
      )
      .max(16)
      .optional(),
    limit: z.number().int().min(1).max(maxLimit).optional(),
    offset: z.number().int().nonnegative().max(maxOffset).optional(),
  })
  .strict();

const dynamicTableSchema = z
  .array(
    z
      .object({
        name: identifier.refine(
          (name) =>
            name.startsWith("studio_") &&
            !publicTableNames.has(name.toLowerCase()) &&
            name.toLowerCase() !== stateTable.name &&
            name.toLowerCase() !== readProjectionTable.name &&
            !nativeReadIndexSqlNames.some((reserved) => reserved === name.toLowerCase()),
        ),
        kind: z.enum(["nodes", "edges", "objects"]),
        primaryKey: z.array(identifier).min(1).max(2),
        columns: z
          .array(
            z
              .object({
                name: identifier,
                kind: z.enum(["text", "integer", "number", "boolean", "json"]),
                required: z.boolean().optional(),
                sourceField: z.string().max(512).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(4096),
        system: z.string().max(256),
        objectType: z.string().max(256).optional(),
      })
      .strict(),
  )
  .max(600);

class ProjectionTable<Row extends StructuredIndexRow = StructuredIndexRow> extends Table<Row> {
  readonly tableName: string;

  constructor(
    database: Database,
    public readonly schema: StructuredIndexTable,
  ) {
    super(database, schema.columns.map(sqliteColumn), { primaryKey: schema.primaryKey });
    this.tableName = schema.name;
  }

  replaceAll(rows: readonly Row[]): void {
    this.db.raw.exec(`DELETE FROM ${quoteIdentifier(this.tableName)}`);
    for (const row of rows) this.insertSync(this.keyOf(row), row);
  }

  /** The caller holds the writer transaction and has verified the cache generation. */
  publishRows(
    rows: readonly Row[],
    previous?: ReadonlyMap<string, PublishedRow>,
    prepared?: ReadonlyMap<string, PublishedRow>,
  ): ReadonlyMap<string, PublishedRow> {
    const next = prepared ?? new Map<string, PublishedRow>();
    const changed: { row: Row; key: PublishedRow["key"]; existed: boolean }[] = [];
    for (const row of rows) {
      const key = this.keyOf(row),
        encoded = JSON.stringify(key);
      if (!prepared && next.has(encoded))
        throw new DomainError(
          "structured_index_rows",
          "The projection contains duplicate row identities.",
        );
      const fingerprint = prepared?.get(encoded)?.fingerprint ?? sha256(JSON.stringify(row));
      if (!prepared) (next as Map<string, PublishedRow>).set(encoded, { key, fingerprint });
      const before = previous?.get(encoded);
      if (before?.fingerprint !== fingerprint) changed.push({ row, key, existed: !!before });
    }
    if (!previous) this.replaceAll(rows);
    else {
      for (const [encoded, row] of previous) if (!next.has(encoded)) this.deleteSync(row.key);
      for (const { row, key, existed } of changed) {
        if (existed) this.updateSync(key, row);
        else this.insertSync(key, row);
      }
    }
    return next;
  }

  select(filter: WhereFilter, limit: number, offset: number, columns: string[]): Row[] {
    const selected = columns.map(quoteIdentifier);
    const order = this.primaryKey.map(quoteIdentifier).join(", ");
    const where = filter.clause ? ` WHERE ${filter.clause}` : "";
    const sql = `SELECT ${selected.join(", ")} FROM ${quoteIdentifier(this.tableName)}${where} ORDER BY ${order} LIMIT ? OFFSET ?`;
    const values = [...filter.values, limit, offset];
    const size = selected
      .map((column) => `COALESCE(length(CAST(${column} AS BLOB)), 0)`)
      .join(" + ");
    const page = this.db.raw
      .prepare(`SELECT COALESCE(SUM(${size}), 0) AS bytes FROM (${sql})`)
      .get(...values) as { bytes: number };
    if (page.bytes > maxPageBytes) {
      throw new DomainError(
        "structured_index_page_too_large",
        "The page exceeds 8 MiB. Select fewer columns or reduce the limit.",
        [],
        413,
      );
    }
    return this.db.raw
      .prepare(sql)
      .all(...values)
      .map((row) => this.materialize(row as Record<string, unknown>)!);
  }
}

function statusFor(state: StateRow | undefined): StructuredIndexStatus {
  return state
    ? {
        generation: state.generation,
        sourceFingerprint: state.source_fingerprint,
        modelId: state.model_id,
        revision: state.revision,
        nodeCount: state.node_count,
        edgeCount: state.edge_count,
        sourceCount: state.source_count,
      }
    : { ...emptyStatus };
}

function invalidQuery(message: string): never {
  throw new DomainError("invalid_structured_index_query", message, [], 400);
}

function scalarBinding(column: StructuredIndexColumn, value: Scalar, isNested: boolean): SqlValue {
  if (value === null) return null;
  if (isNested) return typeof value === "boolean" ? Number(value) : value;
  switch (column.kind) {
    case "text":
      if (typeof value === "string") return value;
      break;
    case "boolean":
      if (typeof value === "boolean") return Number(value);
      break;
    case "integer":
      if (typeof value === "number" && Number.isSafeInteger(value)) return value;
      break;
    case "number":
      if (typeof value === "number") return value;
      break;
    case "json":
      return JSON.stringify(value);
  }
  return invalidQuery(`Column "${column.name}" expects a ${column.kind} value.`);
}

function matchNested(
  column: StructuredIndexColumn,
  path: string,
  values: readonly Scalar[],
): WhereFilter {
  const expression = `json_type(${quoteIdentifier(column.name)}, ?)`;
  const text = values.filter((value): value is string => typeof value === "string");
  const numeric = values.filter((value): value is number => typeof value === "number");
  const boolean = [
    ...new Set(values.filter((value): value is boolean => typeof value === "boolean")),
  ];
  const embeddedBoolean = boolean.length
    ? Filter.raw(`${expression} IN (${boolean.map(() => "?").join(", ")})`, [
        path,
        ...boolean.map(String),
      ])
    : undefined;
  return Filter.or(
    values.includes(null) ? Filter.jsonEq(column.name, path, null) : undefined,
    text.length
      ? Filter.and(
          Filter.raw(`${expression} = 'text'`, [path]),
          Filter.jsonIn(column.name, path, text),
        )
      : undefined,
    numeric.length
      ? Filter.and(
          Filter.raw(`${expression} IN ('integer','real')`, [path]),
          Filter.jsonIn(column.name, path, numeric),
        )
      : undefined,
    embeddedBoolean,
  );
}

function compilePredicate(
  schema: StructuredIndexTable,
  predicate: StructuredIndexPredicate,
): WhereFilter {
  const column = schema.columns.find((candidate) => candidate.name === predicate.field);
  if (!column) return invalidQuery(`Unknown column "${predicate.field}" in "${schema.name}".`);
  const field = quoteIdentifier(column.name);
  const { op, value, path } = predicate;
  if (path && column.kind !== "json")
    return invalidQuery(`Column "${column.name}" has no JSON paths.`);
  const jsonPath = path
    ? "$" +
      path
        .map((segment) => (typeof segment === "number" ? `[${segment}]` : `."${segment}"`))
        .join("")
    : undefined;
  const expression = jsonPath ? `json_extract(${field}, ?)` : field;
  const bindings = jsonPath ? [jsonPath] : [];
  if (op === "isNull" || op === "isNotNull") {
    if (value !== undefined) return invalidQuery(`"${op}" does not take a value.`);
    return Filter.raw(`${expression} IS ${op === "isNotNull" ? "NOT " : ""}NULL`, bindings);
  }
  if (op === "in") {
    if (!Array.isArray(value) || value.length === 0)
      return invalidQuery('"in" requires a nonempty value array.');
    return jsonPath
      ? matchNested(column, jsonPath, value as Scalar[])
      : Filter.in(
          column.name,
          (value as Scalar[]).map((item) => scalarBinding(column, item, false)),
        );
  }
  if (value === undefined || Array.isArray(value))
    return invalidQuery(`"${op}" requires a scalar value.`);
  const binding = scalarBinding(column, value as Scalar, jsonPath !== undefined);
  if (op === "eq" || op === "neq") {
    const eq = jsonPath
      ? matchNested(column, jsonPath, [value as Scalar])
      : Filter.eq(column.name, binding);
    return op === "eq" ? eq : Filter.not(eq);
  }
  if (op === "contains") {
    if (typeof value !== "string" || (!jsonPath && column.kind !== "text")) {
      return invalidQuery('"contains" requires a string value and a text column or JSON path.');
    }
    const contains = Filter.raw(`instr(${expression}, ?) > 0`, [...bindings, value]);
    return jsonPath
      ? Filter.and(Filter.raw(`typeof(${expression}) = 'text'`, bindings), contains)
      : contains;
  }
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    (!jsonPath && (column.kind === "boolean" || column.kind === "json"))
  ) {
    return invalidQuery(`"${op}" requires a number or text value in a comparable column.`);
  }
  const operator = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[op];
  const compared = Filter.raw(`${expression} ${operator} ?`, [...bindings, binding]);
  if (!jsonPath) return compared;
  const compatible = typeof value === "number" ? "IN ('integer','real')" : "= 'text'";
  return Filter.and(Filter.raw(`json_type(${field}, ?) ${compatible}`, [jsonPath]), compared);
}

const sourceObjectId = (source: StructuredIndexSource): string | undefined =>
  source.objectId ?? (typeof source.data?.id === "string" ? source.data.id : undefined);
const objectKey = (type: string, id: string): string => JSON.stringify([type, id]);
const stringField = (value: unknown): string | null => (typeof value === "string" ? value : null);

function appendRow(
  tables: Map<string, StructuredIndexRow[]>,
  name: string,
  row: StructuredIndexRow,
): void {
  const target = tables.get(name);
  if (target) target.push(row);
  else tables.set(name, [row]);
}

function provenance(source: StructuredIndexSource | undefined): StructuredIndexRow {
  return { source_path: source?.path ?? null, source_checksum: source?.checksum ?? null };
}

type SourceCatalog = ReturnType<typeof createSourceObjectCatalog>;

function* projectSources(
  snapshot: StructuredIndexSnapshot,
  catalog: SourceCatalog,
  rows: Map<string, StructuredIndexRow[]>,
) {
  let count = 0;
  const sourceByEntity = new Map<string, StructuredIndexSource>();
  const objects = new Map<string, StructuredIndexSource>();
  const ambiguous = new Set<string>();
  for (const source of snapshot.sources) {
    if (++count % 128 === 0) yield;
    const type = source.objectType;
    const id = sourceObjectId(source);
    appendRow(rows, "studio_source_files", {
      path: source.path,
      checksum: source.checksum,
      kind: source.kind,
      object_type: type ?? null,
      object_id: id ?? null,
      entity_id: source.entityId ?? (source.kind === "entity" ? (id ?? null) : null),
    });
    if (source.kind !== "dot-local") {
      if (id) sourceByEntity.set(objectKey(source.kind, id), source);
      continue;
    }
    if (!type || !id || !source.data) continue;
    const key = objectKey(type, id);
    if (objects.has(key)) ambiguous.add(key);
    else objects.set(key, source);
  }
  for (const key of ambiguous) objects.delete(key);
  for (const source of objects.values()) {
    if (++count % 128 === 0) yield;
    const type = source.objectType!;
    const id = sourceObjectId(source)!;
    const data = source.data!;
    const entry = catalog.get(type);
    const system = entry?.system ?? "dot-local";
    if (source.entityId && !sourceByEntity.has(objectKey("entity", source.entityId))) {
      sourceByEntity.set(objectKey("entity", source.entityId), source);
    }
    appendRow(rows, "studio_source_objects", {
      object_type: type,
      object_id: id,
      system_id: system,
      entity_id: source.entityId ?? null,
      name: stringField(data.name),
      title: stringField(data.title),
      description: stringField(data.description),
      body: source.body ?? null,
      data,
      ...provenance(source),
    });
    if (entry) {
      appendRow(
        rows,
        entry.table.name,
        projectFields({ object_id: id }, data, entry.table.columns, true),
      );
      for (const relation of entry.definition.relations ?? []) {
        const path = `relations.${relation.path}`;
        const value = nestedValue(data, path);
        const targets = relation.cardinality === "many" && Array.isArray(value) ? value : [value];
        for (const target of new Set(targets)) {
          if (typeof target !== "string") continue;
          appendRow(rows, "studio_source_relations", {
            source_type: type,
            source_id: id,
            relation_path: path,
            relation_kind: relation.kind,
            source_system: system,
            target_type: relation.targetType,
            target_id: target,
            target_system: catalog.get(relation.targetType)?.system ?? null,
            target_exists: objects.has(objectKey(relation.targetType, target)),
          });
        }
      }
    }
    if (type === "work_item") {
      const queue = nestedValue(data, "task.queueId");
      if (typeof queue === "string")
        appendRow(rows, "studio_task_membership", {
          work_item_id: id,
          queue_id: queue,
          task_kind: stringField(nestedValue(data, "task.kind")),
          queue_exists: objects.has(objectKey("task_queue", queue)),
        });
    }
  }
  return sourceByEntity;
}

function* projectSnapshotSteps(
  snapshot: StructuredIndexSnapshot,
  diagrams: StructuredIndexTable[],
  catalog: SourceCatalog,
) {
  const rows = new Map<string, StructuredIndexRow[]>();
  const sources = yield* projectSources(snapshot, catalog, rows);
  let count = 0;
  const diagramsBySystem = new Map(
    diagrams.map((schema) => [objectKey(schema.system!, schema.kind), schema]),
  );
  const { document, profile } = snapshot;
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  for (const node of Object.values(document.entities)) {
    if (++count % 128 === 0) yield;
    const type = nodeTypes.get(node.type);
    const system = type?.systemId ?? profile.id;
    const local = type?.localTypeId ?? node.type;
    appendRow(rows, "studio_nodes", {
      id: node.id,
      type: node.type,
      system_id: system,
      local_type: local,
      label: node.label,
      properties: node.properties,
      ports: node.ports ?? null,
      metadata: node.metadata ?? null,
      tags: node.tags ?? null,
      flex: node.flex ?? null,
      ...provenance(sources.get(objectKey("entity", node.id))),
    });
    const schema = diagramsBySystem.get(objectKey(system, "nodes"))!;
    appendRow(
      rows,
      schema.name,
      projectFields(
        {
          id: node.id,
          local_type: local,
          metadata: node.metadata ?? null,
          tags: node.tags ?? null,
          flex: node.flex ?? null,
        },
        node.properties,
        schema.columns,
        false,
      ),
    );
  }
  for (const edge of Object.values(document.relationships)) {
    if (++count % 128 === 0) yield;
    const type = edgeTypes.get(edge.type);
    const system = type?.systemId ?? profile.id;
    const local = type?.localTypeId ?? edge.type;
    const authoredSource =
      sources.get(objectKey("relationship", edge.id)) ??
      (isDotLocalSourceType(type) ? sources.get(objectKey("entity", edge.sourceId)) : undefined);
    appendRow(rows, "studio_edges", {
      id: edge.id,
      type: edge.type,
      system_id: system,
      local_type: local,
      label: edge.label ?? null,
      source_id: edge.sourceId,
      target_id: edge.targetId,
      source_port_id: edge.sourcePortId ?? null,
      target_port_id: edge.targetPortId ?? null,
      properties: edge.properties,
      metadata: edge.metadata ?? null,
      tags: edge.tags ?? null,
      flex: edge.flex ?? null,
      ...provenance(authoredSource),
    });
    const schema = diagramsBySystem.get(objectKey(system, "edges"))!;
    appendRow(
      rows,
      schema.name,
      projectFields(
        {
          id: edge.id,
          local_type: local,
          metadata: edge.metadata ?? null,
          tags: edge.tags ?? null,
          flex: edge.flex ?? null,
        },
        edge.properties,
        schema.columns,
        false,
      ),
    );
  }
  for (const view of [
    projectView(document, profile, ALL_VIEW_ID),
    ...Object.values(document.views),
  ]) {
    yield;
    appendRow(rows, "studio_views", {
      id: view.id,
      name: view.name,
      view_type_id: view.viewTypeId ?? "general",
      parent_view_id: view.parentViewId ?? null,
      is_all: view.id === ALL_VIEW_ID,
      layout: view.layout ?? null,
      node_hints: view.nodeHints ?? null,
      ...provenance(sources.get(objectKey("view", view.id))),
    });
    for (const node of Object.values(view.nodes)) {
      if (++count % 128 === 0) yield;
      appendRow(rows, "studio_occurrences", {
        view_id: view.id,
        kind: "node",
        id: node.id,
        object_id: node.entityId,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        source_occurrence_id: null,
        target_occurrence_id: null,
        routing: null,
        routing_points: null,
        route_mode: null,
        label_placement: null,
        layout_hint: view.nodeHints?.[node.id] ?? null,
      });
    }
    for (const edge of Object.values(view.edges)) {
      if (++count % 128 === 0) yield;
      appendRow(rows, "studio_occurrences", {
        view_id: view.id,
        kind: "edge",
        id: edge.id,
        object_id: edge.relationshipId,
        x: null,
        y: null,
        width: null,
        height: null,
        source_occurrence_id: edge.sourceOccurrenceId,
        target_occurrence_id: edge.targetOccurrenceId,
        routing: edge.routing ?? null,
        routing_points: edge.routingPoints ?? null,
        route_mode: edge.routeMode ?? null,
        label_placement: edge.labelPlacement ?? null,
        layout_hint: null,
      });
    }
  }
  for (const [index, issue] of (snapshot.issues ?? []).entries()) {
    appendRow(rows, "studio_issues", {
      id: index + 1,
      code: issue.code,
      message: issue.message,
      severity: issue.severity,
      element_ids: issue.elementIds,
    });
  }
  return rows;
}

function projectSnapshot(
  snapshot: StructuredIndexSnapshot,
  diagrams: StructuredIndexTable[],
  catalog: SourceCatalog,
) {
  const steps = projectSnapshotSteps(snapshot, diagrams, catalog);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

async function prepareSteps<T>(steps: Generator<void, T>, signal?: AbortSignal): Promise<T> {
  let deadline = performance.now() + 6;
  signal?.throwIfAborted();
  let next = steps.next();
  while (!next.done) {
    signal?.throwIfAborted();
    if (performance.now() >= deadline) {
      await yieldTurn(0, undefined, { signal });
      deadline = performance.now() + 6;
    }
    next = steps.next();
  }
  signal?.throwIfAborted();
  return next.value;
}

const baseIndexes = [
  ["studio_nodes_kind", "studio_nodes", ["system_id", "local_type"]],
  ["studio_edges_kind", "studio_edges", ["system_id", "local_type"]],
  ["studio_edges_source", "studio_edges", ["source_id"]],
  ["studio_edges_target", "studio_edges", ["target_id"]],
  ["studio_occurrences_object", "studio_occurrences", ["kind", "object_id"]],
  ["studio_source_files_object", "studio_source_files", ["kind", "object_type", "object_id"]],
  ["studio_source_objects_system", "studio_source_objects", ["system_id", "object_type"]],
  ["studio_source_relations_target", "studio_source_relations", ["target_type", "target_id"]],
  ["studio_source_relations_system", "studio_source_relations", ["source_system", "relation_kind"]],
  ["studio_task_membership_queue", "studio_task_membership", ["queue_id"]],
] as const;
const reservedSqlNames = new Set([
  ...publicTableNames,
  stateTable.name,
  readProjectionTable.name,
  ...nativeReadIndexSqlNames,
  ...baseIndexes.map(([name]) => name),
]);
const indexedFields = new Set([
  "local_type",
  "status",
  "taskKind",
  "eventKind",
  "wbsCode",
  "category",
  "owner",
  "outcomeKey",
  "task__queueId",
]);

const studioApplicationId = 0x73747564;

/** Read-only projections in a dedicated Studio database using the native Table API. */
export class StructuredIndex {
  private readonly db: Database;
  private readonly state: ProjectionTable<StateRow>;
  private readonly readProjection: ProjectionTable<ReadProjectionRow>;
  private readonly nativeRead: NativeReadIndex;
  private readonly base: ProjectionTable[];
  private readonly sourceCatalog: ReturnType<typeof createSourceObjectCatalog>;
  private readonly modelId: string | undefined;
  private publishedQueryTables?: PublishedQueryTables;
  private cachedSnapshot?: { dataVersion: number; json: string };
  private readonly preparedPublications = new WeakMap<
    PreparedStructuredPublication,
    PreparedProjection
  >();

  constructor({
    path,
    busyTimeoutMs = 5000,
    driver = "bun",
    customSQLite,
    modelId,
    sourceDefinitions,
  }: StructuredIndexOptions) {
    this.modelId = modelId;
    this.sourceCatalog = createSourceObjectCatalog(reservedSqlNames, sourceDefinitions);
    this.db = new Database(
      { path, busyTimeoutMs, driver, ...(customSQLite ? { customSQLite } : {}) },
      {
        loadVectorExtension: false,
        registerRegexp: false,
      },
    );
    this.base = baseTables.map((schema) => new ProjectionTable(this.db, schema));
    this.state = new ProjectionTable<StateRow>(this.db, stateTable);
    this.readProjection = new ProjectionTable<ReadProjectionRow>(this.db, readProjectionTable);
    this.nativeRead = new NativeReadIndex(this.db, modelId);
    try {
      this.assertOwnership();
      this.db.initialize();
      this.db.raw
        .transaction(() => {
          this.assertOwnership();
          this.state.initialize();
          this.readProjection.initialize();
          this.readState();
          this.nativeRead.initialize();
          for (const table of this.base) table.initialize();
          for (const [name, table, columns] of baseIndexes) this.createIndex(name, table, columns);
          this.db.raw.exec(`PRAGMA application_id = ${studioApplicationId}`);
        })
        .immediate();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  private assertOwnership(): void {
    const id = this.db.raw.prepare("PRAGMA application_id").get() as
      | { application_id: number }
      | undefined;
    if (id?.application_id === studioApplicationId) return;
    const occupied = this.db.raw
      .prepare("SELECT 1 FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' LIMIT 1")
      .get();
    if (id?.application_id !== 0 || occupied)
      throw new DomainError(
        "structured_index_owner",
        "The configured SQLite database is not owned by Studio.",
        [],
        409,
      );
  }

  private createIndex(name: string, table: string, columns: readonly string[]): void {
    this.db.raw.exec(
      `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(name)} ON ${quoteIdentifier(table)} (${columns.map(quoteIdentifier).join(", ")})`,
    );
  }

  private readState(): StateRow | undefined {
    const state = this.state.readSync(1);
    if (state && this.modelId !== undefined && state.model_id !== this.modelId)
      throw new DomainError(
        "structured_index_model",
        "The Studio cache belongs to another model.",
        [],
        409,
      );
    if (state && state.version !== schemaVersion) {
      throw new DomainError(
        "structured_index_version",
        "The structured cache uses an unsupported schema version.",
        [],
        503,
      );
    }
    return state;
  }

  private dynamicTables(state: StateRow): StructuredIndexTable[] {
    const result = dynamicTableSchema.safeParse(state.dynamic_tables);
    if (!result.success)
      throw new DomainError(
        "structured_index_catalog",
        "The cache table catalog is invalid.",
        [],
        503,
      );
    return result.data;
  }

  private tablesFor(state: StateRow | undefined): StructuredIndexTable[] {
    return [...baseTables, ...(state ? this.dynamicTables(state) : [])];
  }

  status(): StructuredIndexStatus {
    return statusFor(this.readState());
  }

  describe(): StructuredIndexTable[] {
    return structuredClone(this.tablesFor(this.readState()));
  }

  publishNative(snapshot: NativeReadSnapshot, options: { expectedGeneration?: number } = {}) {
    return this.nativeRead.publish(snapshot, options);
  }
  readNative(type: string, id: string, options?: SourceReadOptions) {
    return this.nativeRead.read(type, id, options);
  }
  listNative(options: NativeReadListOptions = {}) {
    return this.nativeRead.list(options);
  }
  nativeObjects(options?: SourceReadOptions) {
    return this.nativeRead.all(options);
  }
  nativeStatus() {
    return this.nativeRead.status();
  }
  nativeObservationToken() {
    return this.nativeRead.observationToken();
  }

  /** Publication ordering is scoped to one durable serving-cache incarnation. */
  publicationVersion():
    | { epoch: string; generation: number; sourceFingerprint: string }
    | undefined {
    return this.db.raw
      .transaction(() => {
        const state = this.readState();
        const row = this.db.raw
          .prepare(
            `SELECT version, generation, epoch, model_id, revision, source_fingerprint FROM ${quoteIdentifier(readProjectionTable.name)} WHERE id = 1`,
          )
          .get() as
          | Pick<
              ReadProjectionRow,
              "version" | "generation" | "epoch" | "model_id" | "revision" | "source_fingerprint"
            >
          | undefined;
        if (!state || !row) return;
        this.assertReadProjection(row, state);
        return {
          epoch: row.epoch!,
          generation: row.generation,
          sourceFingerprint: row.source_fingerprint,
        };
      })
      .deferred();
  }

  private dataVersion(): number | undefined {
    const row = this.db.raw.prepare("PRAGMA main.data_version").get() as
      | { data_version: number }
      | undefined;
    return row?.data_version;
  }

  /** Keep just the verified snapshot, not the profile, source objects or mutable caller data. */
  readSnapshot(): Pick<StructuredReadProjection, "snapshot" | "pendingSourceWrite"> | undefined {
    // Sample before reading: a peer commit during a miss can cause an extra miss, never a
    // stale hit. Local publications and confirmations invalidate explicitly after commit.
    const dataVersion = this.dataVersion();
    if (this.cachedSnapshot && this.cachedSnapshot.dataVersion === dataVersion)
      return JSON.parse(this.cachedSnapshot.json);
    this.cachedSnapshot = undefined;
    const projection = this.readModel();
    if (!projection) return;
    const { snapshot, pendingSourceWrite } = projection;
    const result = { snapshot, pendingSourceWrite };
    if (dataVersion !== undefined && Number.isSafeInteger(dataVersion))
      this.cachedSnapshot = { dataVersion, json: JSON.stringify(result) };
    return result;
  }

  /** Read one atomic generation without opening or locking source storage. */
  readModel(): StructuredReadProjection | undefined {
    return this.db.raw
      .transaction(() => {
        const state = this.readState();
        const row = this.readProjection.readSync(1);
        if (!state || !row) return;
        this.assertReadProjection(row, state);
        if (sha256(`${row.payload}\0${JSON.stringify(row.fingerprints)}`) !== row.content_hash)
          throw new DomainError(
            "structured_index_projection",
            "The saved read projection failed its content digest check.",
            [],
            503,
          );
        let payload: {
          document: ModelDocument;
          profile: Profile;
          retainedViews: Record<string, ViewSourceRetention>;
          sourceObjects: SourceObject[];
          issues: Diagnostic[];
        };
        try {
          payload = JSON.parse(row.payload);
        } catch {
          throw new DomainError(
            "structured_index_projection",
            "The saved read projection is invalid; reconciliation is required.",
            [],
            503,
          );
        }
        if (
          payload?.document?.id !== state.model_id ||
          payload.document.revision !== state.revision ||
          !payload.profile ||
          !payload.retainedViews ||
          !Array.isArray(payload.sourceObjects) ||
          !Array.isArray(payload.issues)
        )
          throw new DomainError(
            "structured_index_projection",
            "The saved read projection does not match its generation.",
            [],
            503,
          );
        return {
          snapshot: {
            document: payload.document,
            checksum: row.source_fingerprint,
            projectionEpoch: row.epoch!,
            projectionGeneration: row.generation,
          },
          profile: payload.profile,
          retainedViews: payload.retainedViews,
          sourceObjects: payload.sourceObjects,
          sourceObservedAt: row.observed_at,
          generation: row.generation,
          issues: payload.issues,
          pendingSourceWrite: row.pending_source_write,
        };
      })
      .deferred();
  }

  /** Lightweight durable hashes let watcher events recognize writes already published here. */
  publishedSources(): PublishedSourceManifest | undefined {
    return this.db.raw
      .transaction(() => {
        const state = this.readState();
        const row = this.db.raw
          .prepare(
            `SELECT version, generation, epoch, model_id, revision, source_fingerprint, fingerprints, pending_source_write FROM ${quoteIdentifier(readProjectionTable.name)} WHERE id = 1`,
          )
          .get() as
          | (Pick<
              ReadProjectionRow,
              "version" | "generation" | "epoch" | "model_id" | "revision" | "source_fingerprint"
            > & { fingerprints: string; pending_source_write: number })
          | undefined;
        if (!state || !row) return;
        this.assertReadProjection(row, state);
        let fingerprints: Record<string, unknown>;
        try {
          fingerprints = JSON.parse(row.fingerprints);
        } catch {
          throw new DomainError(
            "structured_index_projection",
            "The saved source manifest is invalid; reconciliation is required.",
            [],
            503,
          );
        }
        if (
          !fingerprints ||
          typeof fingerprints !== "object" ||
          Array.isArray(fingerprints) ||
          Object.values(fingerprints).some(
            (value) => typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value),
          )
        )
          throw new DomainError(
            "structured_index_projection",
            "The saved source manifest is invalid; reconciliation is required.",
            [],
            503,
          );
        return {
          generation: row.generation,
          fingerprints: new Map(Object.entries(fingerprints) as [string, string][]),
          pendingSourceWrite: row.pending_source_write !== 0,
        };
      })
      .deferred();
  }

  private assertReadProjection(
    row: Pick<
      ReadProjectionRow,
      "version" | "generation" | "epoch" | "model_id" | "revision" | "source_fingerprint"
    >,
    state: StateRow,
  ): void {
    if (
      !validProjectionEpoch(row.epoch) ||
      row.version !== readProjectionVersion ||
      row.generation !== state.generation ||
      row.model_id !== state.model_id ||
      row.revision !== state.revision ||
      row.source_fingerprint !== state.source_fingerprint
    )
      throw new DomainError(
        "structured_index_projection",
        "The saved read projection does not match its generation.",
        [],
        503,
      );
  }

  /** Confirmation is a separate local transaction; no SQLite transaction spans file I/O. */
  confirmSourceWrite(generation: number): void {
    this.db.raw
      .transaction(() => {
        const state = this.readState();
        if (state?.generation !== generation)
          throw new DomainError(
            "structured_index_generation_conflict",
            "A newer projection replaced the pending source write.",
            [],
            409,
          );
        this.db.raw
          .prepare(
            `UPDATE ${quoteIdentifier(readProjectionTable.name)} SET pending_source_write = 0 WHERE id = 1 AND generation = ?`,
          )
          .run(generation);
      })
      .immediate();
    this.cachedSnapshot = undefined;
  }

  private *projectionHeaderSteps(
    snapshot: StructuredIndexSnapshot,
  ): Generator<void, ProjectionHeader> {
    if (!snapshot.sourceFingerprint || snapshot.sourceFingerprint.length > 256) {
      throw new DomainError(
        "structured_index_fingerprint",
        "A bounded source fingerprint is required.",
      );
    }
    const sources = [...this.sourceCatalog.values()].map(({ table }) => table);
    const diagrams = diagramTables(snapshot.profile, [
      ...reservedSqlNames,
      ...sources.map(({ name }) => name),
    ]);
    const dynamic = [...diagrams, ...sources];
    const loaded = dynamicTableSchema.safeParse(dynamic);
    if (!loaded.success)
      throw new DomainError(
        "structured_index_catalog",
        "The source defines unsupported cache table metadata.",
      );
    yield;
    // Additive base-column changes must also repopulate unchanged source snapshots.
    const shape = sha256(
      JSON.stringify({ base: baseTables, readProjection: readProjectionTable, dynamic }),
    );
    const issues = sha256(JSON.stringify(snapshot.issues ?? []));
    const payload = JSON.stringify({
      document: snapshot.document,
      profile: snapshot.profile,
      retainedViews: snapshot.readProjection?.retainedViews ?? {},
      sourceObjects: snapshot.readProjection?.sourceObjects ?? [],
      issues: snapshot.issues ?? [],
    });
    yield;
    const fingerprints = Object.fromEntries(
      [
        ...(snapshot.sourceFingerprints ??
          new Map(snapshot.sources.map((source) => [source.path, source.checksum]))),
      ].sort(([left], [right]) => left.localeCompare(right)),
    );
    const encodedFingerprints = JSON.stringify(fingerprints);
    const contentHash = sha256(`${payload}\0${encodedFingerprints}`);
    return {
      snapshot,
      diagrams,
      dynamic,
      shape,
      issues,
      payload,
      fingerprints,
      encodedFingerprints,
      contentHash,
    };
  }

  /** CPU preparation is disposable and cooperative; it never opens a SQLite writer transaction. */
  async preparePublication(
    snapshot: StructuredIndexSnapshot,
    signal?: AbortSignal,
  ): Promise<PreparedStructuredPublication> {
    signal?.throwIfAborted();
    // The caller can continue editing its document while this job yields. Its
    // mutable references must never change the rows between preparation and SQL.
    const owned = structuredClone(snapshot);
    await yieldTurn(0, undefined, { signal });
    const header = await prepareSteps(this.projectionHeaderSteps(owned), signal);
    await yieldTurn(0, undefined, { signal });
    const rows = await prepareSteps(
      projectSnapshotSteps(owned, header.diagrams, this.sourceCatalog),
      signal,
    );
    const tableFingerprints = new Map<string, string>();
    const rowFingerprints = new Map<string, ReadonlyMap<string, PublishedRow>>();
    let deadline = performance.now() + 6;
    let count = 0;
    for (const schema of [...baseTables, ...header.dynamic]) {
      signal?.throwIfAborted();
      const table = new ProjectionTable(this.db, schema);
      const next = new Map<string, PublishedRow>();
      const digest = createHash("sha256").update("[");
      let first = true;
      for (const row of rows.get(schema.name) ?? []) {
        const key = table.keyOf(row),
          encodedKey = JSON.stringify(key);
        if (next.has(encodedKey))
          throw new DomainError(
            "structured_index_rows",
            "The projection contains duplicate row identities.",
          );
        const encodedRow = JSON.stringify(row);
        if (!first) digest.update(",");
        first = false;
        digest.update(encodedRow);
        next.set(encodedKey, { key, fingerprint: sha256(encodedRow) });
        if (++count % 128 === 0 && performance.now() >= deadline) {
          await yieldTurn(0, undefined, { signal });
          deadline = performance.now() + 6;
        }
      }
      tableFingerprints.set(schema.name, digest.update("]").digest("hex"));
      rowFingerprints.set(schema.name, next);
    }
    signal?.throwIfAborted();
    const handle = Object.freeze({ kind: "prepared-studio-publication" as const });
    this.preparedPublications.set(handle, { ...header, rows, tableFingerprints, rowFingerprints });
    return handle;
  }

  /** Only the short guarded row/payload/metadata publication remains synchronous and atomic. */
  publishPrepared(
    handle: PreparedStructuredPublication,
    options: { expectedGeneration?: number; expectedEpoch?: string } = {},
  ): StructuredIndexStatus {
    const prepared = this.preparedPublications.get(handle);
    if (!prepared)
      throw new DomainError(
        "structured_index_preparation",
        "The index preparation is invalid or already consumed.",
      );
    try {
      return this.sync(prepared.snapshot, options, handle);
    } finally {
      this.preparedPublications.delete(handle);
    }
  }

  sync(
    snapshot: StructuredIndexSnapshot,
    options: { expectedGeneration?: number; expectedEpoch?: string } = {},
    preparation?: PreparedStructuredPublication,
  ): StructuredIndexStatus {
    const prepared = preparation && this.preparedPublications.get(preparation);
    if (preparation && (!prepared || prepared.snapshot !== snapshot))
      throw new DomainError(
        "structured_index_preparation",
        "The index preparation does not belong to this snapshot.",
      );
    let header: ProjectionHeader;
    if (prepared) header = prepared;
    else {
      const steps = this.projectionHeaderSteps(snapshot);
      let next = steps.next();
      while (!next.done) next = steps.next();
      header = next.value;
    }
    const {
      diagrams,
      dynamic,
      shape,
      issues,
      payload,
      fingerprints,
      encodedFingerprints,
      contentHash,
    } = header;
    let publishedQueryTables: PublishedQueryTables | undefined;
    const result = this.db.raw
      .transaction(() => {
        const state = this.readState();
        const generation = state?.generation ?? 0;
        const previousProjection = this.db.raw
          .prepare(
            `SELECT version, generation, epoch, content_hash, payload, fingerprints, pending_source_write FROM ${quoteIdentifier(readProjectionTable.name)} WHERE id = 1`,
          )
          .get() as
          | (Pick<
              ReadProjectionRow,
              "version" | "generation" | "epoch" | "content_hash" | "payload"
            > & { fingerprints: string; pending_source_write: number })
          | undefined;
        // Chosen inside the SQLite writer transaction: another process preserves
        // the first publisher's epoch rather than inventing its own process token.
        const epoch = validProjectionEpoch(previousProjection?.epoch)
          ? previousProjection.epoch
          : randomUUID();
        // Read while the writer transaction excludes other publishers. This
        // connection's own commits keep data_version stable; a peer commit
        // invalidates every saved row digest, including otherwise unchanged
        // tables that a repair or external tool may have altered.
        const dataVersion = this.dataVersion();
        const previousTables = this.publishedQueryTables;
        const reusableTables =
          previousTables &&
          Number.isSafeInteger(dataVersion) &&
          previousTables.dataVersion === dataVersion &&
          previousTables.epoch === epoch &&
          previousTables.generation === generation &&
          previousTables.shape === shape &&
          state?.shape_fingerprint === shape &&
          previousProjection?.version === readProjectionVersion &&
          previousProjection.generation === generation
            ? previousTables
            : undefined;
        const { document } = snapshot;
        if (
          (this.modelId !== undefined && this.modelId !== document.id) ||
          (state && state.model_id !== document.id)
        )
          throw new DomainError(
            "structured_index_model",
            "The Studio cache belongs to another model.",
            [],
            409,
          );
        if (
          (options.expectedEpoch !== undefined && options.expectedEpoch !== epoch) ||
          (options.expectedGeneration !== undefined && options.expectedGeneration !== generation) ||
          (options.expectedGeneration === undefined &&
            state?.model_id === document.id &&
            document.revision < state.revision)
        ) {
          throw new DomainError(
            "structured_index_generation_conflict",
            "The cache changed after the source scan began.",
            [],
            409,
          );
        }
        if (
          state?.source_fingerprint === snapshot.sourceFingerprint &&
          state.model_id === document.id &&
          state.revision === document.revision &&
          state.shape_fingerprint === shape &&
          state.issue_fingerprint === issues &&
          previousProjection?.version === readProjectionVersion &&
          previousProjection.generation === generation &&
          previousProjection.epoch === epoch &&
          previousProjection.content_hash === contentHash &&
          previousProjection.payload === payload &&
          previousProjection.fingerprints === encodedFingerprints
        ) {
          if ((previousProjection.pending_source_write !== 0) !== !!snapshot.pendingSourceWrite)
            this.db.raw
              .prepare(
                `UPDATE ${quoteIdentifier(readProjectionTable.name)} SET pending_source_write = ? WHERE id = 1`,
              )
              .run(snapshot.pendingSourceWrite ? 1 : 0);
          publishedQueryTables = reusableTables;
          return statusFor(state);
        }
        const rows = prepared?.rows ?? projectSnapshot(snapshot, diagrams, this.sourceCatalog);
        const tableFingerprints = new Map<string, string>();
        const publishedRows = new Map<string, ReadonlyMap<string, PublishedRow>>();
        const unchanged = (name: string): boolean => {
          const fingerprint =
            prepared?.tableFingerprints.get(name) ?? sha256(JSON.stringify(rows.get(name) ?? []));
          tableFingerprints.set(name, fingerprint);
          const previousRows = reusableTables?.rows.get(name);
          if (previousRows && reusableTables?.fingerprints.get(name) === fingerprint) {
            publishedRows.set(name, previousRows);
            return true;
          }
          return false;
        };
        const newShapes = new Map(dynamic.map((schema) => [schema.name, JSON.stringify(schema)]));
        const occupied = new Set(
          [...reservedSqlNames, ...newShapes.keys()].map((name) => name.toLowerCase()),
        );
        for (const previous of state ? this.dynamicTables(state) : []) {
          if (newShapes.get(previous.name) !== JSON.stringify(previous)) {
            this.db.raw.exec(`DROP TABLE ${quoteIdentifier(previous.name)}`);
            continue;
          }
          // A new table can claim the name of an optional index on an unchanged table.
          for (const { name } of previous.columns) {
            const index = `${previous.name}_by_${name}`;
            if (!indexedFields.has(name) || !newShapes.has(index.toLowerCase())) continue;
            const owned = this.db.raw
              .prepare(
                "SELECT 1 FROM sqlite_schema WHERE type = 'index' AND name = ? AND tbl_name = ?",
              )
              .get(index, previous.name);
            if (owned) this.db.raw.exec(`DROP INDEX ${quoteIdentifier(index)}`);
          }
        }
        for (const table of this.base)
          if (!unchanged(table.tableName))
            publishedRows.set(
              table.tableName,
              table.publishRows(
                rows.get(table.tableName) ?? [],
                reusableTables?.rows.get(table.tableName),
                prepared?.rowFingerprints.get(table.tableName),
              ),
            );
        for (const schema of dynamic) {
          if (unchanged(schema.name)) continue;
          const table = new ProjectionTable(this.db, schema);
          table.initialize();
          publishedRows.set(
            schema.name,
            table.publishRows(
              rows.get(schema.name) ?? [],
              reusableTables?.rows.get(schema.name),
              prepared?.rowFingerprints.get(schema.name),
            ),
          );
          for (const { name } of schema.columns) {
            const index = `${schema.name}_by_${name}`;
            if (indexedFields.has(name) && !occupied.has(index.toLowerCase()))
              this.createIndex(index, schema.name, [name]);
          }
        }
        const next: StateRow = {
          id: 1,
          version: schemaVersion,
          generation: generation + 1,
          source_fingerprint: snapshot.sourceFingerprint,
          shape_fingerprint: shape,
          issue_fingerprint: issues,
          model_id: document.id,
          revision: document.revision,
          node_count: rows.get("studio_nodes")?.length ?? 0,
          edge_count: rows.get("studio_edges")?.length ?? 0,
          source_count: snapshot.sources.length,
          dynamic_tables: dynamic,
        };
        this.state.upsertSync(1, next);
        this.readProjection.upsertSync(1, {
          id: 1,
          version: readProjectionVersion,
          generation: next.generation,
          epoch,
          model_id: document.id,
          revision: document.revision,
          source_fingerprint: snapshot.sourceFingerprint,
          content_hash: contentHash,
          payload,
          fingerprints,
          observed_at: snapshot.readProjection?.sourceObservedAt ?? new Date().toISOString(),
          pending_source_write: !!snapshot.pendingSourceWrite,
        });
        if (Number.isSafeInteger(dataVersion))
          publishedQueryTables = {
            epoch,
            generation: next.generation,
            shape,
            dataVersion: dataVersion!,
            fingerprints: tableFingerprints,
            rows: publishedRows,
          };
        return statusFor(next);
      })
      .immediate();
    // Only a successful SQLite commit can establish reuse for the next one.
    // Failed transactions retain the last successfully published generation.
    this.publishedQueryTables = publishedQueryTables;
    this.cachedSnapshot = undefined;
    return result;
  }

  query(input: StructuredIndexQuery): StructuredIndexQueryResult {
    const parsed = querySchema.safeParse(input);
    if (!parsed.success) return invalidQuery(parsed.error.issues[0]?.message ?? "Invalid query.");
    const { table, where = [], limit = 100, offset = 0 } = parsed.data;
    return this.db.raw
      .transaction(() => {
        const state = this.readState();
        const schema = this.tablesFor(state).find((definition) => definition.name === table);
        if (!schema) return invalidQuery(`Unknown structured table "${table}".`);
        const tableColumns = schema.columns.map((column) => column.name);
        const columns = parsed.data.columns ?? tableColumns;
        if (columns.some((column) => !tableColumns.includes(column)))
          return invalidQuery(`Unknown selected column in "${table}".`);
        const filter = Filter.and(...where.map((predicate) => compilePredicate(schema, predicate)));
        const rows = new ProjectionTable(this.db, schema).select(filter, limit, offset, columns);
        return { table, columns, rows, limit, offset, status: statusFor(state) };
      })
      .deferred();
  }

  close(): void {
    this.db.close();
  }
}

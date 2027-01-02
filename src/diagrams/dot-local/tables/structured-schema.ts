import { createHash } from "node:crypto";
import {
  createNativeSourceCatalog,
  type NativeSourceDefinition,
} from "../../../app/source-catalog.ts";
import type { Profile, PropertySpec } from "../../contracts.js";
import { booleanConverter, type Column, coreDefinitions } from "../native.js";

export type StructuredIndexRow = Record<string, unknown>;
export type StructuredColumnKind = "text" | "integer" | "number" | "boolean" | "json";
export interface StructuredIndexColumn {
  name: string;
  kind: StructuredColumnKind;
  required?: boolean;
  sourceField?: string;
}

export interface StructuredIndexTable {
  name: string;
  kind:
    | "nodes"
    | "edges"
    | "views"
    | "occurrences"
    | "sources"
    | "objects"
    | "relations"
    | "issues"
    | "tasks";
  primaryKey: string[];
  columns: StructuredIndexColumn[];
  system?: string;
  objectType?: string;
}

const table = (
  name: string,
  kind: StructuredIndexTable["kind"],
  primaryKey: string[],
  columns: StructuredIndexColumn[],
): StructuredIndexTable => ({ name: `studio_${name}`, kind, primaryKey, columns });
const text = (name: string, required = false): StructuredIndexColumn => ({
  name,
  kind: "text",
  ...(required ? { required } : {}),
});
const json = (name: string, required = false): StructuredIndexColumn => ({
  name,
  kind: "json",
  ...(required ? { required } : {}),
});
const number = (name: string): StructuredIndexColumn => ({ name, kind: "number" });

const identity = [
  text("id", true),
  text("type", true),
  text("system_id", true),
  text("local_type", true),
  text("label"),
];
const provenance = [text("source_path"), text("source_checksum")];
export const baseTables = [
  table(
    "source_files",
    "sources",
    ["path"],
    [
      text("path", true),
      text("checksum", true),
      text("kind", true),
      text("object_type"),
      text("object_id"),
      text("entity_id"),
    ],
  ),
  table(
    "nodes",
    "nodes",
    ["id"],
    [
      ...identity,
      json("properties", true),
      json("ports"),
      json("metadata"),
      json("tags"),
      json("flex"),
      ...provenance,
    ],
  ),
  table(
    "edges",
    "edges",
    ["id"],
    [
      ...identity,
      text("source_id", true),
      text("target_id", true),
      text("source_port_id"),
      text("target_port_id"),
      json("properties", true),
      json("metadata"),
      json("tags"),
      json("flex"),
      ...provenance,
    ],
  ),
  table(
    "views",
    "views",
    ["id"],
    [
      text("id", true),
      text("name", true),
      text("view_type_id", true),
      text("parent_view_id"),
      { name: "is_all", kind: "boolean" },
      json("layout"),
      json("node_hints"),
      ...provenance,
    ],
  ),
  table(
    "occurrences",
    "occurrences",
    ["view_id", "kind", "id"],
    [
      text("view_id", true),
      text("kind", true),
      text("id", true),
      text("object_id", true),
      number("x"),
      number("y"),
      number("width"),
      number("height"),
      text("source_occurrence_id"),
      text("target_occurrence_id"),
      text("routing"),
      json("routing_points"),
      text("route_mode"),
      json("label_placement"),
      json("layout_hint"),
    ],
  ),
  table(
    "source_objects",
    "objects",
    ["object_type", "object_id"],
    [
      text("object_type", true),
      text("object_id", true),
      text("system_id", true),
      text("entity_id"),
      text("name"),
      text("title"),
      text("description"),
      text("body"),
      json("data", true),
      ...provenance,
    ],
  ),
  table(
    "source_relations",
    "relations",
    ["source_type", "source_id", "relation_path", "target_type", "target_id"],
    [
      text("source_type", true),
      text("source_id", true),
      text("relation_path", true),
      text("relation_kind", true),
      text("source_system", true),
      text("target_type", true),
      text("target_id", true),
      text("target_system"),
      { name: "target_exists", kind: "boolean", required: true },
    ],
  ),
  table(
    "task_membership",
    "tasks",
    ["work_item_id"],
    [
      text("work_item_id", true),
      text("queue_id", true),
      text("task_kind"),
      { name: "queue_exists", kind: "boolean", required: true },
    ],
  ),
  table(
    "issues",
    "issues",
    ["id"],
    [
      { name: "id", kind: "integer", required: true },
      text("code", true),
      text("message", true),
      text("severity", true),
      json("element_ids", true),
    ],
  ),
] as const;

export const stateTable = {
  ...table(
    "index_state",
    "sources",
    ["id"],
    [
      { name: "id", kind: "integer", required: true },
      { name: "version", kind: "integer", required: true },
      { name: "generation", kind: "integer", required: true },
      text("source_fingerprint", true),
      text("shape_fingerprint", true),
      text("issue_fingerprint", true),
      text("model_id", true),
      { name: "revision", kind: "integer", required: true },
      { name: "node_count", kind: "integer", required: true },
      { name: "edge_count", kind: "integer", required: true },
      { name: "source_count", kind: "integer", required: true },
      json("dynamic_tables", true),
    ],
  ),
};

const jsonConverter = {
  toDB: (value: unknown) => {
    if (value === null) return null;
    const encoded = JSON.stringify(value, (_key, field: unknown) => {
      if (
        typeof field === "undefined" ||
        typeof field === "function" ||
        typeof field === "symbol" ||
        (typeof field === "number" && !Number.isFinite(field))
      )
        throw new TypeError("Structured cache values must be valid JSON.");
      return field;
    });
    if (encoded === undefined) throw new TypeError("Structured cache values must be valid JSON.");
    return encoded;
  },
  fromDB: (value: unknown) => (value === null ? null : (JSON.parse(String(value)) as unknown)),
};

export function sqliteColumn(column: StructuredIndexColumn): Column {
  const { name, kind, required } = column;
  return {
    name,
    sqlType:
      kind === "integer" || kind === "boolean" ? "INTEGER" : kind === "number" ? "REAL" : "TEXT",
    ...(required ? { constraints: "NOT NULL" } : {}),
    ...(kind === "json"
      ? { converter: jsonConverter }
      : kind === "boolean"
        ? { converter: booleanConverter }
        : {}),
  };
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sqlName(value: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(value)) return value;
  const slug = value.replace(/[^A-Za-z0-9_]/g, "_").slice(0, 58);
  return `f_${slug}_${sha256(value).slice(0, 12)}`;
}

function uniqueColumnNames(
  fields: Map<string, StructuredColumnKind>,
  base: readonly StructuredIndexColumn[],
): StructuredIndexColumn[] {
  const used = new Set(base.map((column) => column.name.toLowerCase()));
  // Keep wide custom profiles within SQLite's column and expression limits.
  // The generic row retains every source field, including fields past this bound.
  return [...fields]
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(0, 512)
    .map(([sourceField, kind]) => {
      const preferred = sqlName(sourceField.replaceAll(".", "__"));
      let name = preferred;
      if (used.has(name.toLowerCase()))
        name = `p_${preferred.slice(0, 63)}_${sha256(sourceField).slice(0, 12)}`;
      const prefix = name;
      for (let suffix = 2; used.has(name.toLowerCase()); suffix++) name = `${prefix}_${suffix}`;
      used.add(name.toLowerCase());
      return { name, kind, sourceField };
    });
}

function addField(
  fields: Map<string, StructuredColumnKind>,
  field: string,
  kind: StructuredColumnKind,
): void {
  const existing = fields.get(field);
  if (!existing || existing === kind) fields.set(field, kind);
  else if ([existing, kind].every((value) => value === "integer" || value === "number"))
    fields.set(field, "number");
  else fields.set(field, "json");
}

function propertyKind(property: PropertySpec): StructuredColumnKind {
  return property.type === "string" || property.type === "enum" ? "text" : property.type;
}

export function diagramTables(
  profile: Profile,
  reservedNames: Iterable<string>,
): StructuredIndexTable[] {
  const systems = new Set([
    profile.id,
    ...(profile.systems ?? []).map((pin) => pin.id),
    ...[...profile.nodeTypes, ...profile.edgeTypes].map((type) => type.systemId ?? profile.id),
  ]);
  const names = new Set<string>();
  const tableNames = new Set(reservedNames);
  const definitions: StructuredIndexTable[] = [];
  for (const system of [...systems].sort()) {
    let name = system
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "_")
      .slice(0, 65);
    if (names.has(name)) name += `_${sha256(system).slice(0, 12)}`;
    const prefix = name;
    for (let suffix = 2; names.has(name); suffix++) name = `${prefix}_${suffix}`;
    names.add(name);
    for (const [kind, types] of [
      ["nodes", profile.nodeTypes],
      ["edges", profile.edgeTypes],
    ] as const) {
      const fields = new Map<string, StructuredColumnKind>();
      for (const type of types) {
        if ((type.systemId ?? profile.id) !== system) continue;
        for (const [field, property] of Object.entries(type.properties ?? {}))
          addField(fields, field, propertyKind(property));
      }
      const base = [
        text("id", true),
        text("local_type", true),
        json("metadata"),
        json("tags"),
        json("flex"),
      ];
      const preferred = `${name}_${kind}`;
      let tableName = preferred;
      // Native projections keep their names. Numeric fallbacks cannot take another
      // profile's preferred name, which always ends in _nodes or _edges.
      for (let suffix = 2; tableNames.has(`studio_${tableName}`); suffix++)
        tableName = `${preferred}_${suffix}`;
      tableNames.add(`studio_${tableName}`);
      definitions.push({
        ...table(tableName, kind, ["id"], [...base, ...uniqueColumnNames(fields, base)]),
        system,
      });
    }
  }
  return definitions;
}

type JsonShape = {
  type?: string;
  const?: unknown;
  $ref?: string;
  anyOf?: JsonShape[];
  oneOf?: JsonShape[];
  allOf?: JsonShape[];
  properties?: Record<string, JsonShape>;
  $defs?: Record<string, JsonShape>;
};
const schemaKinds = new Map<string, StructuredColumnKind>([
  ["string", "text"],
  ["number", "number"],
  ["integer", "integer"],
  ["boolean", "boolean"],
  ["object", "json"],
  ["array", "json"],
]);

function sourceFields(shape: JsonShape): Map<string, StructuredColumnKind> {
  const result = new Map<string, StructuredColumnKind>();
  const defs = shape.$defs ?? {};
  function visit(
    current: JsonShape,
    path: string,
    depth: number,
    references: ReadonlySet<string>,
  ): void {
    if (depth > 3) return;
    const ref = current.$ref?.match(/^#\/\$defs\/(.+)$/)?.[1];
    if (ref && Object.hasOwn(defs, ref) && !references.has(ref)) {
      visit(defs[ref], path, depth, new Set([...references, ref]));
      return;
    }
    for (const branch of [
      ...(current.anyOf ?? []),
      ...(current.oneOf ?? []),
      ...(current.allOf ?? []),
    ]) {
      visit(branch, path, depth, references);
    }
    const kind = schemaKinds.get(current.type ?? "");
    if (path && kind && (depth === 1 || kind !== "json")) addField(result, path, kind);
    for (const [field, fieldShape] of Object.entries(current.properties ?? {})) {
      visit(fieldShape, path ? `${path}.${field}` : field, depth + 1, references);
    }
  }
  visit(shape, "", 0, new Set());
  return result;
}

interface SourceObjectCatalogEntry {
  system: string;
  definition: NativeSourceDefinition;
  table: StructuredIndexTable;
}

export function createSourceObjectCatalog(
  reservedNames: ReadonlySet<string>,
  definitions: readonly NativeSourceDefinition[] = createNativeSourceCatalog(
    coreDefinitions,
  ).definitions,
): Map<string, SourceObjectCatalogEntry> {
  const catalog = new Map<string, SourceObjectCatalogEntry>();
  for (const definition of definitions) {
    const fields = sourceFields(definition.schema as JsonShape);
    fields.delete("id");
    const base = [text("object_id", true)];
    const preferred = `source_${definition.name}`;
    // Native names start with a lowercase letter: an extra underscore escapes
    // reserved SQL names without claiming another native type's preferred name.
    const name = reservedNames.has(`studio_${preferred}`)
      ? `source__${definition.name}`
      : preferred;
    const definitionTable = table(
      name,
      "objects",
      ["object_id"],
      [...base, ...uniqueColumnNames(fields, base)],
    );
    catalog.set(definition.name, {
      system: definition.group,
      definition,
      table: { ...definitionTable, system: definition.group, objectType: definition.name },
    });
  }
  return catalog;
}

export function nestedValue(record: unknown, path: string): unknown {
  let current = record;
  for (const segment of path.split(".")) {
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, segment))
      return undefined;
    current = (current as StructuredIndexRow)[segment];
  }
  return current;
}

export function projectFields(
  row: StructuredIndexRow,
  data: StructuredIndexRow,
  columns: StructuredIndexColumn[],
  nested: boolean,
): StructuredIndexRow {
  for (const column of columns) {
    if (!column.sourceField) continue;
    const value = nested
      ? nestedValue(data, column.sourceField)
      : Object.hasOwn(data, column.sourceField)
        ? data[column.sourceField]
        : undefined;
    // Incomplete authored objects can retain their supplied JSON. A typed column is
    // populated only if the source value has the expected encoded schema type.
    if (value === null || value === undefined) row[column.name] = null;
    else if (column.kind === "json") row[column.name] = value;
    else if (column.kind === "integer" && typeof value === "number" && Number.isSafeInteger(value))
      row[column.name] = value;
    else if (column.kind === "number" && typeof value === "number" && Number.isFinite(value))
      row[column.name] = value;
    else if (column.kind === "boolean" && typeof value === "boolean") row[column.name] = value;
    else if (column.kind === "text" && typeof value === "string") row[column.name] = value;
    else row[column.name] = null;
  }
  return row;
}

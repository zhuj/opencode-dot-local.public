/** A named slot describes a field in the owner's schema; it never stores another value. */
export interface StructreeSlot {
  readonly name: string;
  readonly path: readonly string[];
  readonly required: boolean;
  readonly kind: "attribute" | "relation";
  readonly schema: Readonly<Record<string, unknown>>;
  readonly target?: Readonly<Record<string, unknown>>;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** JSON Pointer resolution stays inside the published schema, including Effect's $defs. */
function resolve(
  schema: Record<string, unknown>,
  root: Record<string, unknown>,
): Record<string, unknown> {
  const visited = new Set<string>();
  while (
    typeof schema.$ref === "string" &&
    schema.$ref.startsWith("#/") &&
    !visited.has(schema.$ref)
  ) {
    visited.add(schema.$ref);
    let value: unknown = root;
    for (const part of schema.$ref.slice(2).split("/")) {
      const key = part.replaceAll("~1", "/").replaceAll("~0", "~");
      value = record(value) && Object.hasOwn(value, key) ? value[key] : undefined;
    }
    if (!record(value)) break;
    schema = value;
  }
  if (Array.isArray(schema.anyOf)) {
    const object = schema.anyOf.find((value) => record(value) && value.type !== "null");
    if (record(object) && schema.anyOf.length === 2) return resolve(object, root);
  }
  return schema;
}

/** Both subsystem and generic forms use exactly the same closed schema and named paths. */
export function structreeObjectSchema(
  type: string,
  source: Record<string, unknown>,
): Record<string, unknown> {
  const schema = structuredClone(source);
  const studio = record(schema["x-studio"]) ? schema["x-studio"] : {};
  const targets = record(studio.targets) ? studio.targets : {};
  const slots: StructreeSlot[] = [];
  const walk = (
    value: Record<string, unknown>,
    path: string[],
    required: boolean,
    depth: number,
  ) => {
    const resolved = resolve(value, schema);
    const properties = record(resolved.properties) ? resolved.properties : undefined;
    // Opaque maps remain one schema-owned attribute; their authored keys are not invented slots.
    if (properties && depth < 8) {
      for (const [name, field] of Object.entries(properties)) {
        if (!record(field)) continue;
        const fieldPath = [...path, name];
        const relationPath =
          fieldPath[0] === "relations" ? fieldPath.slice(1).join(".") : fieldPath.join(".");
        const target = record(targets[relationPath]) ? targets[relationPath] : undefined;
        const fieldRequired =
          required && Array.isArray(resolved.required) && resolved.required.includes(name);
        const nested = resolve(field, schema);
        if (target || !record(nested.properties)) {
          slots.push({
            name: fieldPath.join("."),
            path: fieldPath,
            required: fieldRequired,
            kind: target ? "relation" : "attribute",
            schema: structuredClone(field),
            ...(target ? { target: structuredClone(target) } : {}),
          });
        } else walk(field, fieldPath, fieldRequired, depth + 1);
      }
    }
  };
  walk(schema, [], true, 0);
  return {
    ...schema,
    "x-structree": {
      type,
      kind: type.startsWith("edge:") ? "edge" : type === "view" ? "view" : "node",
      slots,
      sourceOfTruth: "subsystem",
      mutation: "patch-explicit-fields",
      omittedFields: "preserve",
      identity: ["type", "id"],
    },
  };
}

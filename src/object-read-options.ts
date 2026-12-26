import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { DomainError } from "#diagram/contracts.js";
import type { SourceList, SourceObject } from "#diagram/dot-local/storage-contracts.js";
import { FrameworkError } from "./lib/errors.ts";
import type { ObjectListContinuation, ReadObject } from "./lib/types.ts";

export const completeVisibleNativeRead = { nativeRead: "complete-visible" } as const;

const segment = "(?!(?:__proto__|prototype|constructor)(?:\\.|$))[A-Za-z_][A-Za-z0-9_-]*";
const fieldPath = new RegExp(`^${segment}(?:\\.${segment}){0,5}$`);

export const objectReadOptions = {
  format: Schema.optionalKey(Schema.Literals(["normalized"])),
  fields: Schema.optionalKey(
    Schema.Array(Schema.String.check(Schema.isMaxLength(120), Schema.isPattern(fieldPath))).check(
      Schema.isMinLength(1),
      Schema.isMaxLength(24),
    ),
  ),
  includeBody: Schema.optionalKey(Schema.Boolean),
};

export interface ObjectReadOptions {
  readonly format?: "normalized";
  readonly fields?: readonly string[];
  readonly includeBody?: boolean;
}

export function usesReadOptions(input: unknown): boolean {
  return (
    input !== null &&
    typeof input === "object" &&
    (Object.hasOwn(input, "format") || Object.hasOwn(input, "fields"))
  );
}

/** Keep the existing input repair/validation boundary; do not echo rejected read arguments. */
export function readInput<A>(
  schema: StandardSchemaWithJSON<Schema.Json, A>,
  redact: (input: unknown) => boolean = usesReadOptions,
): StandardSchemaWithJSON<Schema.Json, A> {
  const standard = schema["~standard"];
  return {
    "~standard": {
      ...standard,
      async validate(input, options) {
        const result = await standard.validate(input, options);
        return result.issues && redact(input)
          ? {
              issues: [
                {
                  message:
                    "Invalid read arguments. Check the tool schema for allowed keys and bounds.",
                },
              ],
            }
          : result;
      },
    },
  } satisfies StandardSchemaWithJSON<Schema.Json, A>;
}

export function readFailure(
  error: unknown,
  { index, offsetPagination }: { index?: number; offsetPagination?: boolean } = {},
): never {
  if (!(error instanceof DomainError || error instanceof FrameworkError)) throw error;
  const messages = new Map([
    ["NOT_FOUND", "The selected source does not exist or is not visible."],
    [
      "OBJECT_STORAGE_UNAVAILABLE",
      "The selected subsystem source reader is unavailable in this host profile.",
    ],
    ["OBJECT_STORAGE_REQUIRED", "Select storageId when multiple object scopes are mounted."],
    [
      "UNKNOWN_TYPE",
      "Select a registered type using objects_definitions if this host exposes it; otherwise consult a host or catalog with that lookup.",
    ],
    [
      "UNKNOWN_SOURCE_TYPE",
      "Select a canonical type using structree_types if this host exposes it; otherwise consult a supporting host or catalog (for example, development or full) with the relevant sources.",
    ],
    ["UNKNOWN_STORAGE", "Select a mounted storageId."],
    [
      "DUPLICATE_ID",
      "Multiple native sources claim an identity. Resolve the duplicate source files before retrying.",
    ],
    [
      "CURSOR_MISMATCH",
      "Keep the original type and limit and use the offset from the continuation.",
    ],
    ["SNAPSHOT_UNAVAILABLE", "Restart the list without a cursor to obtain a fresh observation."],
    [
      "NATIVE_PROJECTION_INCOMPLETE",
      "Reconcile the mounted native source inventory before retrying the read.",
    ],
    [
      "UNSUPPORTED_CAPABILITY",
      offsetPagination
        ? "Qualified source pages use offset and limit, not cursors."
        : "This read does not support the selected capability. Check the host and tool schema.",
    ],
  ]);
  throw new FrameworkError(
    error.code,
    messages.get(error.code) ?? "The selected source could not be read.",
    {
      retryAutomatically: false,
      ...(error.code === "SNAPSHOT_UNAVAILABLE" &&
      error instanceof FrameworkError &&
      error.details.restartRequired === true
        ? { restartRequired: true }
        : {}),
      ...(index === undefined ? {} : { index }),
    },
  );
}

type PathTree = Map<string, PathTree | null>;

function insertPath(tree: PathTree, [key, ...remaining]: readonly string[]): void {
  if (key === undefined) return;
  if (!remaining.length) {
    tree.set(key, null);
    return;
  }
  const found = tree.get(key);
  if (found === null) return;
  const branch: PathTree = found ?? new Map();
  tree.set(key, branch);
  insertPath(branch, remaining);
}

function selectFields(source: unknown, tree: PathTree): Record<string, unknown> {
  const selected: Record<string, unknown> = {};
  if (source === null || typeof source !== "object") return selected;
  const prototype = Object.getPrototypeOf(source);
  if (prototype !== Object.prototype && prototype !== null) return selected;
  for (const [key, branch] of tree) {
    const own = Object.getOwnPropertyDescriptor(source, key);
    if (!own || !("value" in own) || own.value === undefined) continue;
    if (branch === null) selected[key] = own.value;
    else {
      const nested = selectFields(own.value, branch);
      if (Object.keys(nested).length) selected[key] = nested;
    }
  }
  return selected;
}

interface ReadWarning {
  readonly code: "PARTIAL_SOURCE" | "UNVERIFIED_IDENTITY" | "INCOMPLETE_SOURCE_LIST";
}

type ReadEnvelope<T> = {
  readonly data: T;
  readonly meta: Readonly<Record<string, unknown>>;
  readonly warnings: readonly ReadWarning[];
  readonly next: readonly ObjectListContinuation[];
};

interface ReadScope {
  readonly storageId?: string;
  readonly reference?: string;
}

interface ReadSource extends ReadScope {
  readonly type: string;
  readonly id: string;
  readonly path: string;
  readonly checksum: string;
  readonly partial: boolean;
  readonly body?: string;
  readonly entityId?: string;
  readonly identity?: Extract<ReadObject, { partial: true }>["identity"];
  readonly assurance?: Pick<NonNullable<ReadObject["assurance"]>, "complete" | "identity">;
}

/** Format the already-authorized source. A field graph is compiled once per request. */
export function createObjectReadView({ fields, format, includeBody }: ObjectReadOptions) {
  const normalized = format === "normalized";
  const tree: PathTree = new Map();
  for (const path of fields ?? []) insertPath(tree, path.split("."));
  const marker = fields === undefined ? {} : { projection: { fields } };
  const legacy = <S extends { readonly object: unknown }>(source: S) =>
    fields === undefined
      ? source
      : { ...source, object: selectFields(source.object, tree), ...marker };

  const entry = (
    object: Record<string, unknown>,
    source: ReadSource,
  ): ReadEnvelope<Record<string, unknown>> => {
    const warnings: ReadWarning[] = [];
    if (source.partial) warnings.push({ code: "PARTIAL_SOURCE" });
    if (source.assurance) warnings.push({ code: "UNVERIFIED_IDENTITY" });
    return {
      data: fields === undefined ? object : selectFields(object, tree),
      meta: { ...source, ...marker },
      warnings,
      next: [],
    };
  };

  const collection = <T>(
    objects: readonly T[],
    meta: Record<string, unknown>,
    next: readonly ObjectListContinuation[] = [],
  ) => {
    if (!normalized) return { ...meta, ...marker, objects };
    const warnings: readonly ReadWarning[] =
      meta.complete === false ? [{ code: "INCOMPLETE_SOURCE_LIST" }] : [];
    return { data: objects, meta: { ...meta, ...marker }, warnings, next } satisfies ReadEnvelope<
      readonly T[]
    >;
  };

  const wantsBody = (legacyBody: boolean) =>
    includeBody ?? (!normalized && fields === undefined && legacyBody);

  const canonical = (source: SourceObject, scope: ReadScope, legacyBody: boolean) => {
    const include = wantsBody(legacyBody);
    if (normalized)
      return entry(source.object, {
        ...scope,
        id: source.id,
        type: source.type,
        entityId: source.entityId,
        path: source.path,
        checksum: source.checksum,
        partial: source.partial,
        ...(include ? { body: source.body } : {}),
      });
    if (include) return legacy(source);
    const { body: _body, ...header } = source;
    return legacy(header);
  };

  const canonicalList = (
    { objects, ...meta }: SourceList & { storageId: string },
    legacyBody: boolean,
  ) => {
    const offset = meta.offset + objects.length;
    const next = offset < meta.total ? [{ offset }] : [];
    return collection(
      objects.map((source) => canonical(source, { storageId: meta.storageId }, legacyBody)),
      meta,
      next,
    );
  };

  return { normalized, legacy, entry, collection, canonical, canonicalList, wantsBody };
}

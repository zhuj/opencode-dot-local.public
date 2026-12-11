import { prepareDomainObject } from "../../subsystems/domain-objects/schema.ts";
import {
  domainSourceDirectory,
  relationAnnotationDirectory,
} from "../../subsystems/domain-objects/storage.ts";
import {
  type Diagnostic,
  DomainError,
  type ModelDocument,
  type ModelTransactionOptions,
  type Profile,
} from "../contracts.js";
import { parseDocument } from "../domain.js";
import { changedNativeFlexCardDiagnostics } from "../flex-cards.js";
import { isLegacyStructreeType } from "../packs/structree.js";
import {
  isRelationObjectId,
  isRelationObjectType,
  relationObjectId,
} from "../relation-object-identity.js";
import { projectRequestedRelationObjects } from "../relation-objects.js";
import { isDotLocalSourceType } from "./catalog.js";
import { STORAGE_CONFIG_FILE, type StorageConfig, sourceText, sourceWithModel } from "./config.js";
import type { SourcePerformanceTrace } from "./performance.js";
import {
  orphanAnnotationFlexDiagnostics,
  reconcileSourceAnnotations,
  sourceAnnotationFor,
  withoutSourceAnnotations,
} from "./source-annotations.js";
import type { SourceChange, SourceEntry } from "./source-files.js";
import { preserveHiddenViewSources } from "./view-source-retention.js";

/** Removing an edge must not silently detach annotations or occurrences of that edge object. */
export function assertRelationObjectReferences(
  previous: ModelDocument,
  updated: ModelDocument,
): void {
  const removed = Object.keys(previous.relationships).filter(
    (id) => !Object.hasOwn(updated.relationships, id),
  );
  if (!removed.length) return;
  const objects = new Set(removed.map(relationObjectId));
  if (
    Object.values(updated.relationships).some(
      (edge) => objects.has(edge.sourceId) || objects.has(edge.targetId),
    ) ||
    Object.values(updated.views).some((view) =>
      Object.values(view.nodes).some((node) => objects.has(node.entityId)),
    )
  )
    throw new DomainError(
      "SOURCE_OBJECT_IN_USE",
      "Remove references or occurrences of this relationship object before deleting its canonical edge.",
      [],
      409,
    );
}

export interface ParsedFile extends SourceEntry {
  readonly kind: "entity" | "relationship" | "view" | "config" | "annotation";
  readonly data: unknown;
  readonly key: string;
}

// Internal identity-bound handoff: only this planner can associate validated
// structured values with generated source bytes. Serialized/external changes
// never acquire this trust, and changing a planned path or byte string revokes it.
const preparedSources = new WeakMap<
  SourceChange,
  {
    path: string;
    contents: string;
    expectedChecksum: string | null;
    kind: Exclude<ParsedFile["kind"], "config">;
    key: string;
    data: unknown;
  }
>();

function hasJsonShape(value: unknown): boolean {
  const pending = [value],
    seen = new Set<object>();
  while (pending.length) {
    const item = pending.pop();
    if (item === null || typeof item === "string" || typeof item === "boolean") continue;
    if (typeof item === "number") {
      if (!Number.isFinite(item)) return false;
      continue;
    }
    if (!item || typeof item !== "object" || seen.has(item)) return false;
    seen.add(item);
    if (Array.isArray(item)) for (const value of item) pending.push(value);
    else {
      const prototype = Object.getPrototypeOf(item);
      if (prototype !== Object.prototype && prototype !== null) return false;
      for (const value of Object.values(item)) if (value !== undefined) pending.push(value);
    }
  }
  return true;
}

function hasPreparedIdentity(kind: ParsedFile["kind"], key: string, data: unknown): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  return kind === "view" && key === allLayoutKey
    ? Reflect.get(data, "kind") === "all-layout"
    : Reflect.get(data, "id") === key;
}

export function preparedSourceData(
  change: SourceChange,
): Pick<ParsedFile, "kind" | "key" | "data"> | undefined {
  const prepared = preparedSources.get(change);
  if (
    !prepared ||
    prepared.path !== change.path ||
    prepared.contents !== change.contents ||
    prepared.expectedChecksum !== change.expectedChecksum
  )
    return;
  return { kind: prepared.kind, key: prepared.key, data: structuredClone(prepared.data) };
}

interface ModelReadSet {
  readonly storageId: string;
  readonly document: ModelDocument;
  readonly profile: Pick<Profile, "nodeTypes" | "edgeTypes"> & { readonly id?: string };
  readonly issues: readonly Diagnostic[];
  readonly files: readonly ParsedFile[];
  readonly format: StorageConfig["modeler"]["format"];
  readonly nativeNodes: ReadonlySet<string>;
  readonly nativeEdges: ReadonlySet<string>;
  /** Includes identities kept by the native source even when they have no visible node. */
  readonly retainedNodes: ReadonlySet<string>;
}

export const allLayoutKey = "@all";
export const filenameFor = (directory: string, id: string, format: string) =>
  `${directory}/${encodeURIComponent(id)}.${format}`;
export const allLayoutSource = (layout: ModelDocument["allLayout"]) => ({
  kind: "all-layout",
  nodes: layout?.nodes ?? {},
  edges: layout?.edges ?? {},
  ...(layout?.layout !== undefined ? { layout: layout.layout } : {}),
  ...(layout?.nodeHints !== undefined ? { nodeHints: layout.nodeHints } : {}),
});

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

function assertVisibleView(raw: unknown, projected: unknown): void {
  if (!raw || typeof raw !== "object" || !projected || typeof projected !== "object") return;
  const hasHidden = ["nodes", "edges", "nodeHints"].some((field) => {
    const stored: unknown = Reflect.get(raw, field);
    if (!stored || typeof stored !== "object") return false;
    const visible: unknown = Reflect.get(projected, field);
    return Object.keys(stored).some(
      (key) => !visible || typeof visible !== "object" || !Object.hasOwn(visible, key),
    );
  });
  if (hasHidden)
    throw new DomainError(
      "VIEW_HAS_HIDDEN_SOURCES",
      "This view retains unavailable source placements. Run bun run doctor from the project to repair stale placements; restore archived sources if reported.",
      [],
      409,
    );
}

function assertSourceOwnership(
  base: ModelReadSet,
  updated: ModelDocument,
  newRelationNodes: ReadonlySet<string>,
): void {
  const previous = base.document;
  assertRelationObjectReferences(previous, updated);
  for (const node of Object.values(updated.entities)) {
    const type = base.profile.nodeTypes.find((type) => type.id === node.type);
    if (
      (isRelationObjectId(node.id) || isRelationObjectType(type, base.profile.id)) &&
      !base.nativeNodes.has(node.id) &&
      !newRelationNodes.has(node.id)
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "A relationship object is a projection of its existing edge source, never a new node definition.",
        [],
        409,
      );
    if (
      isLegacyStructreeType(type) &&
      (!previous.entities[node.id] || previous.entities[node.id].type !== node.type)
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Create Structree objects through their native dot-local source schema. Historical diagram-only records remain readable.",
        [],
        409,
      );
    if (
      isDotLocalSourceType(type) &&
      (!base.nativeNodes.has(node.id) ||
        !same(
          withoutSourceAnnotations("node", node),
          withoutSourceAnnotations("node", previous.entities[node.id]),
        ))
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Edit this source record in Sources. Its complete schema and Markdown are authoritative.",
        [],
        409,
      );
  }
  for (const id of base.nativeNodes)
    if (
      !same(
        withoutSourceAnnotations("node", previous.entities[id]),
        withoutSourceAnnotations("node", updated.entities[id]),
      )
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Delete or edit this record through Sources; remove its occurrence to hide it from one view.",
        [],
        409,
      );
  for (const id of base.nativeEdges)
    if (
      !same(
        withoutSourceAnnotations("edge", previous.relationships[id]),
        withoutSourceAnnotations("edge", updated.relationships[id]),
      )
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Edit the relation field in its source record. It is shared by every view.",
        [],
        409,
      );
  for (const edge of Object.values(updated.relationships))
    if (
      isDotLocalSourceType(base.profile.edgeTypes.find((type) => type.id === edge.type)) &&
      !base.nativeEdges.has(edge.id)
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Add this relation in its owning source record. Use the property port to find its field.",
        [],
        409,
      );
  for (const edge of Object.values(updated.relationships))
    if (
      isLegacyStructreeType(base.profile.edgeTypes.find((type) => type.id === edge.type)) &&
      (!previous.relationships[edge.id] || previous.relationships[edge.id].type !== edge.type)
    )
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Create Structree relationships through the owning native source field.",
        [],
        409,
      );
}

/** A new optional node must equal the readonly projection of an already-owned edge. */
function validatedRelationNodes(base: ModelReadSet, updated: ModelDocument): Set<string> {
  const profile = { ...base.profile, id: base.profile.id ?? base.document.profile.id };
  const candidates = Object.values(updated.entities).filter(
    (node) =>
      !base.nativeNodes.has(node.id) &&
      (isRelationObjectId(node.id) ||
        isRelationObjectType(
          profile.nodeTypes.find((type) => type.id === node.type),
          profile.id,
        )),
  );
  if (!candidates.length) return new Set();
  const expected = new Map(
    projectRequestedRelationObjects(
      { ...base.document, profile },
      candidates.map((node) => node.id),
    ).map((node) => [node.id, node]),
  );
  for (const node of candidates)
    if (!same(expected.get(node.id), node))
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "A relationship object must match its existing canonical edge projection; it cannot define separate node data.",
        [],
        409,
      );
  return new Set(expected.keys());
}

/** Prepare exact source changes, including retained ownership, without a mount or writer. */
export function planModelChanges(
  base: ModelReadSet,
  transform: (document: ModelDocument) => ModelDocument,
  options: ModelTransactionOptions = {},
  performanceTrace?: SourcePerformanceTrace,
): SourceChange[] {
  if (base.issues.some((entry) => entry.severity === "error"))
    throw new DomainError(
      "SOURCE_ISSUES",
      "Repair conflicting source identities before editing.",
      [...base.issues],
      409,
    );
  const previous = base.document;
  const sourceProfile = base.profile.id
    ? base.profile
    : { ...base.profile, id: previous.profile.id };
  const updated = parseDocument(transform(structuredClone(previous)));
  if (updated.id !== base.storageId || updated.revision !== previous.revision + 1)
    throw new DomainError(
      "INVALID_TRANSACTION",
      "A transaction must preserve storage identity and advance revision once.",
    );
  const newRelationNodes = validatedRelationNodes(base, updated);
  assertSourceOwnership(base, updated, newRelationNodes);
  const nativeNodes = new Set([...base.nativeNodes, ...newRelationNodes]);
  const nativeCardErrors: Diagnostic[] = [];
  for (const id of base.nativeEdges) {
    const after = updated.relationships[id];
    if (after)
      nativeCardErrors.push(
        ...changedNativeFlexCardDiagnostics(
          previous.relationships[id],
          after,
          updated.flexCardTypes,
          "edge",
        ),
      );
    if (nativeCardErrors.length >= 100) break;
  }
  if (nativeCardErrors.length)
    throw new DomainError(
      "invalid_flex_cards",
      "New or changed native relationship cards require compatible card definitions.",
      nativeCardErrors.slice(0, 100),
      422,
    );
  const annotations = reconcileSourceAnnotations(
    base.files.filter((file) => file.kind === "annotation"),
  );
  const annotationById = new Map(annotations.map((record) => [record.annotation.id, record]));
  const orphanCardErrors = orphanAnnotationFlexDiagnostics(
    previous,
    updated,
    annotations.map((record) => record.annotation),
  );
  if (orphanCardErrors.length)
    throw new DomainError("model_invalid", orphanCardErrors[0].message, orphanCardErrors, 409);
  const stored = new Map<string, ParsedFile>();
  const paths = new Set<string>();
  for (const file of base.files) {
    const identity = `${file.kind}:${file.key}`;
    if (paths.has(file.path))
      throw new DomainError(
        "DUPLICATE_SOURCE_ID",
        "Multiple source files claim the same object or path. Resolve the collision before editing.",
        [],
        409,
      );
    paths.add(file.path);
    if (file.kind === "annotation" && annotationById.get(file.key)?.primary !== file) continue;
    if (stored.has(identity))
      throw new DomainError(
        "DUPLICATE_SOURCE_ID",
        "Multiple source files claim the same object or path. Resolve the collision before editing.",
        [],
        409,
      );
    stored.set(identity, file);
  }
  for (const id of Object.keys(updated.entities)) {
    if (
      !previous.entities[id] &&
      (base.retainedNodes.has(id) ||
        (!previous.relationships[id] && stored.has(`relationship:${id}`)))
    )
      throw new DomainError(
        "SOURCE_ID_COLLISION",
        "A retained source already owns this ID.",
        [],
        409,
      );
  }
  for (const id of Object.keys(updated.relationships)) {
    if (!previous.relationships[id] && base.retainedNodes.has(id))
      throw new DomainError(
        "SOURCE_ID_COLLISION",
        "A retained source already owns this ID.",
        [],
        409,
      );
  }
  const changes: SourceChange[] = [];
  const serialize = (work: () => string) =>
    performanceTrace
      ? performanceTrace.measure("transaction.serialize", work, (value) => ({
          bytes: Buffer.byteLength(value, "utf8"),
        }))
      : work();
  const put = (
    kind: ParsedFile["kind"],
    key: string,
    data: unknown,
    directory: string,
    before: unknown,
  ) => {
    const old = stored.get(`${kind}:${key}`);
    if (same(data, before) && old) return;
    if (old && before === undefined && data !== undefined)
      throw new DomainError(
        "SOURCE_ID_COLLISION",
        "A retained source file already owns this ID.",
        [],
        409,
      );
    if (kind === "view" && old) {
      if (options.preserveHiddenViewIds?.includes(key))
        data = preserveHiddenViewSources(old.data, before, data);
      else assertVisibleView(old.data, before);
    }
    if ((kind === "entity" || kind === "relationship") && data !== undefined) {
      const previousSide =
        old?.data && typeof old.data === "object"
          ? Reflect.get(old.data, "properties")?.side
          : undefined;
      const nextSide = Reflect.get(data as object, "properties")?.side;
      try {
        data = prepareDomainObject(
          kind,
          data as { type: string },
          sourceProfile,
          {
            allowLegacyPresentation: previousSide !== undefined && previousSide === nextSide,
            defaultModelId: previous.id,
          },
          old?.data,
        );
      } catch (error) {
        throw new DomainError(
          "INVALID_DOMAIN_OBJECT",
          error instanceof Error
            ? error.message
            : "The semantic object does not match its domain schema.",
          [],
          422,
        );
      }
    }
    const migrate =
      old &&
      data !== undefined &&
      (kind === "entity" || kind === "relationship" || kind === "annotation") &&
      !old.path.startsWith(`${directory}/`);
    const path = !migrate && old ? old.path : filenameFor(directory, key, base.format);
    if (migrate) {
      if (paths.has(path))
        throw new DomainError(
          "SOURCE_ID_COLLISION",
          "The canonical domain path is already owned by another source. Original files were retained.",
          [],
          409,
        );
      changes.push({ path: old.path, expectedChecksum: old.checksum, contents: null });
    }
    if (kind === "annotation")
      for (const legacy of annotationById.get(key)?.legacy ?? [])
        changes.push({ path: legacy.path, expectedChecksum: legacy.checksum, contents: null });
    const change = {
      path,
      expectedChecksum: migrate ? null : (old?.checksum ?? null),
      contents: data === undefined ? null : serialize(() => sourceText(data, path)),
    };
    changes.push(change);
    if (
      change.contents !== null &&
      kind !== "config" &&
      hasPreparedIdentity(kind, key, data) &&
      hasJsonShape(data)
    ) {
      // Values belong to the JSON document contract. Normalize optional
      // undefined fields the same way source serialization does, after retained
      // hidden placements have been merged into the authored value above.
      // Unusual retained YAML scalars use the ordinary exact-byte parser.
      preparedSources.set(change, {
        ...change,
        contents: change.contents,
        kind,
        key,
        data: JSON.parse(JSON.stringify(data)),
      });
    }
  };
  for (const [kind, before, after, native] of [
    ["entity", previous.entities, updated.entities, nativeNodes],
    ["relationship", previous.relationships, updated.relationships, base.nativeEdges],
    ["view", previous.views, updated.views, new Set<string>()],
  ] as const) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      if (!native.has(key)) {
        const object = after[key] ?? before[key];
        const directory =
          kind === "view"
            ? "views"
            : domainSourceDirectory(kind, object as { type: string }, sourceProfile);
        put(kind, key, after[key], directory, before[key]);
      }
  }
  for (const [kind, native, before, after] of [
    ["node", base.nativeNodes, previous.entities, updated.entities],
    ["edge", base.nativeEdges, previous.relationships, updated.relationships],
  ] as const)
    for (const id of native) {
      const old = before[id] && sourceAnnotationFor(kind, before[id]);
      const next = after[id] && sourceAnnotationFor(kind, after[id]);
      if (!same(old, next)) put("annotation", id, next, relationAnnotationDirectory, old);
    }
  put(
    "view",
    allLayoutKey,
    allLayoutSource(updated.allLayout),
    "views",
    allLayoutSource(previous.allLayout),
  );
  const configFile = stored.get(`config:${base.storageId}`);
  if (!configFile)
    throw new DomainError("MISSING_STORAGE_CONFIG", "The model read-set has no storage manifest.");
  changes.push({
    path: STORAGE_CONFIG_FILE,
    expectedChecksum: configFile.checksum,
    contents: serialize(() => sourceWithModel(configFile.contents, updated)),
  });
  return changes;
}

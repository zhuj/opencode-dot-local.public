import { parseDocument as parseYamlDocument } from "yaml";
import {
  isSharedSemanticSourcePath,
  objectSourceDirectories,
  relationAnnotationSourceDirectories,
} from "../../subsystems/domain-objects/storage.ts";
import {
  type AllViewLayout,
  type DiagramView,
  DomainError,
  type ModelDocument,
} from "../contracts.js";
import { parseDocument } from "../domain.js";
import { assertSafeId } from "../storage.js";
import {
  parseSourceData,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
  type StorageConfig,
} from "./config.js";
import type { DoctorNativeObservation } from "./doctor-native.js";
import { reconcileSourceAnnotations, sourceAnnotationSchema } from "./source-annotations.js";
import { hashSource, type SourceEntry, type SourceFiles } from "./source-files.js";
import { allLayoutKey, type ParsedFile } from "./transaction-preparation.js";

export interface DiagramDoctorFinding {
  code: string;
  severity: "warning" | "error";
  message: string;
  path?: string;
  storageId?: string;
  viewId?: string;
  elementIds?: string[];
  /** Retired-pin findings: the unavailable system id. */
  systemId?: string;
  /** Retired-pin findings: whether doctor --repair may unpin it. */
  repairable?: boolean;
  /** Diagnosed source checksum for native-conversion findings (R4-E3). */
  checksum?: string;
}

export interface DoctorSnapshot {
  root: string;
  manifest: SourceEntry;
  config: StorageConfig;
  files: ParsedFile[];
  document: ModelDocument;
  fingerprint: string;
}

export interface ViewRepair {
  file: ParsedFile;
  contents: string;
  removedNodeIds: string[];
  removedEdgeIds: string[];
  removedHintIds: string[];
  removedMembershipIds: string[];
}

function invalid(code: string, message: string): never {
  throw new DomainError(code, message, [], 409);
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    invalid(
      "INVALID_SOURCE_FILE",
      "A diagram source must contain a valid mapping. Repair its syntax before automatic cleanup.",
    );
  return value as Record<string, unknown>;
}

/** Read authoritative bytes only. Shape errors never turn into evidence of missing objects. */
export async function readDoctorSnapshot(
  files: SourceFiles,
  trustRuntime: boolean,
  signal?: AbortSignal,
  objectFiles: SourceFiles = files,
  admitManifest?: (contents: string) => StorageConfig,
): Promise<DoctorSnapshot> {
  signal?.throwIfAborted();
  const contents = await files.read(STORAGE_CONFIG_FILE);
  if (contents === undefined)
    invalid(
      "MISSING_STORAGE_CONFIG",
      "The existing model manifest is missing. Restore model.yaml before repair.",
    );
  const config =
    admitManifest?.(contents) ?? parseStorageConfig(contents, files.root, trustRuntime);
  const manifest = { path: STORAGE_CONFIG_FILE, contents, checksum: hashSource(contents) };
  const parsed: ParsedFile[] = [];
  const entities: Record<string, unknown> = Object.create(null);
  const relationships: Record<string, unknown> = Object.create(null);
  const views: Record<string, unknown> = Object.create(null);
  const identities = new Set<string>();
  let allLayout: Record<string, unknown> | undefined;
  for (const [directory, kind] of [
    ...objectSourceDirectories,
    ...relationAnnotationSourceDirectories,
    ["views", "view"],
  ] as const) {
    signal?.throwIfAborted();
    const owner = isSharedSemanticSourcePath(`${directory}/source.yaml`) ? objectFiles : files;
    for (const entry of await owner.scan(directory, [".yaml", ".yml", ".json"])) {
      const data = record(parseSourceData(entry.contents, entry.path));
      const key =
        kind === "view" && data.kind === "all-layout" ? allLayoutKey : String(data.id ?? "");
      if (key !== allLayoutKey) assertSafeId(key);
      const identity = `${kind}:${key}`;
      if (kind !== "annotation" && identities.has(identity))
        invalid(
          "DUPLICATE_SOURCE_ID",
          "Multiple diagram files claim the same identity. Resolve the duplicate before repair.",
        );
      identities.add(identity);
      if (kind === "annotation") {
        if (!sourceAnnotationSchema.safeParse(data).success)
          invalid(
            "INVALID_SOURCE_ANNOTATION",
            "A source annotation is invalid. Repair its schema before automatic cleanup.",
          );
      } else if (key === allLayoutKey) {
        if (
          kind !== "view" ||
          Object.keys(data).some(
            (key) => !["kind", "nodes", "edges", "layout", "nodeHints"].includes(key),
          )
        )
          invalid(
            "INVALID_ALL_VIEW",
            "The All-view layout has unsupported fields. Repair its schema before cleanup.",
          );
        const { kind: _kind, ...layout } = data;
        allLayout = layout;
      } else {
        const collection =
          kind === "entity" ? entities : kind === "relationship" ? relationships : views;
        collection[key] = data;
      }
      parsed.push({ ...entry, kind, key, data });
    }
  }
  reconcileSourceAnnotations(parsed.filter((file) => file.kind === "annotation"));
  for (const id of Object.keys(entities))
    if (Object.hasOwn(relationships, id))
      invalid(
        "SOURCE_ID_COLLISION",
        "A diagram entity and relationship share an identity. Resolve the collision before repair.",
      );
  const document = parseDocument({
    schemaVersion: 1,
    id: config.modeler.id,
    name: config.modeler.name,
    revision: config.modeler.revision,
    profile: config.modeler.profile,
    ...(config.modeler.systems ? { systems: config.modeler.systems } : {}),
    ...(config.modeler.flexCardTypes ? { flexCardTypes: config.modeler.flexCardTypes } : {}),
    entities,
    relationships,
    views,
    ...(allLayout ? { allLayout } : {}),
  });
  for (const view of Object.values(document.views))
    for (const entries of [view.nodes, view.edges])
      for (const [id, occurrence] of Object.entries(entries))
        if (id !== occurrence.id)
          invalid(
            "OCCURRENCE_ID_MISMATCH",
            "A stored occurrence key differs from its ID. Repair the identity before automatic cleanup.",
          );
  const fingerprint = hashSource(
    JSON.stringify(
      [manifest, ...parsed].map((file) => [
        isSharedSemanticSourcePath(file.path) ? objectFiles.root : files.root,
        file.path,
        file.checksum,
      ]),
    ),
  );
  return { root: files.root, manifest, config, files: parsed, document, fingerprint };
}

type Availability = "present" | "hidden" | "missing" | "unknown";

/** Preserve both lifecycle-hidden and unverified native identities. Only presentation is repairable. */
export function planViewRepairs(
  snapshot: DoctorSnapshot,
  native: DoctorNativeObservation,
): {
  repairs: ViewRepair[];
  findings: DiagramDoctorFinding[];
} {
  const { document } = snapshot;
  const repairs: ViewRepair[] = [],
    findings: DiagramDoctorFinding[] = [];
  for (const id of Object.keys(document.entities))
    if (native.nodes.has(id))
      invalid(
        "SOURCE_ID_COLLISION",
        "A diagram entity collides with an existing native source. Resolve the identity before repair.",
      );
  for (const id of Object.keys(document.relationships))
    if (native.edges.has(id) || native.nodes.has(id))
      invalid(
        "SOURCE_ID_COLLISION",
        "A diagram relationship collides with an existing native source. Resolve the identity before repair.",
      );
  const nodeState = (id: string): Availability =>
    Object.hasOwn(document.entities, id)
      ? "present"
      : (native.nodes.get(id) ??
        (/^source-[a-f0-9]{40}$/.test(id) && !native.complete ? "unknown" : "missing"));
  const edgeState = (id: string): Availability => {
    const edge = document.relationships[id];
    if (!edge) {
      const observed = native.edges.get(id);
      if (observed === "missing" && !native.complete) return "unknown";
      return (
        observed ?? (/^relation-[a-f0-9]{40}$/.test(id) && !native.complete ? "unknown" : "missing")
      );
    }
    const endpoints = [nodeState(edge.sourceId), nodeState(edge.targetId)];
    if (endpoints.includes("unknown")) return "unknown";
    if (endpoints.includes("hidden")) return "hidden";
    return endpoints.includes("missing") ? "missing" : "present";
  };
  for (const file of snapshot.files) {
    if (file.kind !== "view") continue;
    const raw = file.data as DiagramView & { kind?: string };
    const all = file.key === allLayoutKey;
    const view = all ? document.allLayout! : document.views[file.key];
    const next = structuredClone(raw);
    const removedNodeIds: string[] = [],
      removedEdgeIds: string[] = [],
      removedHintIds: string[] = [];
    const hidden = new Set<string>(),
      unknown = new Set<string>();
    const note = (id: string, state: Availability) => {
      if (state === "hidden") hidden.add(id);
      if (state === "unknown") unknown.add(id);
    };
    const occurrenceState = (id: string): Availability => {
      if (all) return nodeState(id);
      const node = (view as DiagramView).nodes[id];
      return node ? nodeState(node.entityId) : "missing";
    };
    for (const id of Object.keys(view.nodes)) {
      const state = occurrenceState(id);
      note(id, state);
      if (state === "missing") {
        delete next.nodes[id];
        removedNodeIds.push(id);
      }
    }
    for (const [id, occurrence] of Object.entries(view.edges)) {
      let state = edgeState(all ? id : (occurrence as DiagramView["edges"][string]).relationshipId);
      if (!all) {
        const edge = occurrence as DiagramView["edges"][string];
        const endpoints = [
          occurrenceState(edge.sourceOccurrenceId),
          occurrenceState(edge.targetOccurrenceId),
        ];
        // An absent raw occurrence is a broken placement even when its source is intentionally hidden.
        if (
          !Object.hasOwn(view.nodes, edge.sourceOccurrenceId) ||
          !Object.hasOwn(view.nodes, edge.targetOccurrenceId)
        )
          state = "missing";
        else if (endpoints.includes("unknown")) state = "unknown";
        else if (endpoints.includes("hidden")) state = "hidden";
        else if (endpoints.includes("missing")) state = "missing";
      }
      note(id, state);
      if (state === "missing") {
        delete next.edges[id];
        removedEdgeIds.push(id);
      }
    }
    for (const id of Object.keys(view.nodeHints ?? {})) {
      const state = all
        ? nodeState(id)
        : Object.hasOwn(next.nodes, id)
          ? occurrenceState(id)
          : "missing";
      note(id, state);
      if (state === "missing") {
        delete next.nodeHints![id];
        removedHintIds.push(id);
      }
    }
    const removedMembershipIds: string[] = [];
    if (!all && next.sourceMembership) {
      for (const [field, entries] of [
        ["nodeIds", next.nodes],
        ["edgeIds", next.edges],
      ] as const) {
        next.sourceMembership[field] = next.sourceMembership[field].filter((id) => {
          if (Object.hasOwn(entries, id)) return true;
          removedMembershipIds.push(id);
          return false;
        });
      }
    }
    const context = { storageId: document.id, viewId: file.key, path: file.path };
    if (hidden.size)
      findings.push({
        ...context,
        code: "HIDDEN_SOURCE_PLACEMENTS",
        severity: "warning",
        message:
          "This view retains archived or deleted native sources. Their geometry was preserved; unarchive or restore those sources before editing the view.",
        elementIds: [...hidden],
      });
    if (unknown.size)
      findings.push({
        ...context,
        code: "UNVERIFIED_SOURCE_PLACEMENTS",
        severity: "error",
        message:
          "Native source discovery is incomplete. Restore the source root or repair its reported source errors before removing these placements.",
        elementIds: [...unknown],
      });
    if (
      !(
        removedNodeIds.length +
        removedEdgeIds.length +
        removedHintIds.length +
        removedMembershipIds.length
      )
    )
      continue;
    const repair = {
      file,
      contents: "",
      removedNodeIds,
      removedEdgeIds,
      removedHintIds,
      removedMembershipIds,
    };
    repair.contents = editView(file, repair, next);
    repairs.push(repair);
  }
  return { repairs, findings };
}

/** Keep unaffected YAML comments/style and values; exact original bytes are backed up separately. */
function editView(file: ParsedFile, repair: ViewRepair, next: DiagramView | AllViewLayout): string {
  if (file.path.endsWith(".json")) return `${JSON.stringify(next, null, 2)}\n`;
  const yaml = parseYamlDocument(file.contents, {
    uniqueKeys: true,
    merge: false,
    logLevel: "silent",
  });
  for (const [field, ids] of [
    ["nodes", repair.removedNodeIds],
    ["edges", repair.removedEdgeIds],
    ["nodeHints", repair.removedHintIds],
  ] as const)
    for (const id of ids) yaml.deleteIn([field, id]);
  if (repair.removedMembershipIds.length)
    yaml.set("sourceMembership", (next as DiagramView).sourceMembership);
  return yaml.toString({ lineWidth: 0 });
}

export function advanceDoctorManifest(
  snapshot: DoctorSnapshot,
  removeSystemIds: readonly string[] = [],
): string {
  if (snapshot.config.modeler.revision >= Number.MAX_SAFE_INTEGER)
    invalid(
      "REVISION_LIMIT",
      "The model revision cannot be advanced safely. No automatic repair was applied.",
    );
  const yaml = parseYamlDocument(snapshot.manifest.contents, {
    uniqueKeys: true,
    merge: false,
    logLevel: "silent",
  });
  // Older manifests legitimately derive their identity from the storage path.
  // Writing a revision-only modeler mapping would make that manifest invalid.
  if (yaml.get("modeler") == null)
    yaml.set(
      "modeler",
      yaml.createNode({
        ...snapshot.config.modeler,
        revision: snapshot.config.modeler.revision + 1,
      }),
    );
  else yaml.setIn(["modeler", "revision"], snapshot.config.modeler.revision + 1);
  if (removeSystemIds.length > 0) {
    const systems = yaml.getIn(["modeler", "systems"]);
    if (systems && typeof systems === "object" && "items" in systems) {
      const seq = systems as { items: unknown[] };
      seq.items = seq.items.filter((item) => {
        const id =
          item !== null && typeof item === "object"
            ? (item as { get?: (key: string) => unknown }).get?.("id")
            : undefined;
        return typeof id !== "string" || !removeSystemIds.includes(id);
      });
    }
  }
  const contents = yaml.toString({ lineWidth: 0 });
  const checked = parseStorageConfig(contents, snapshot.root, false);
  if (
    checked.modeler.id !== snapshot.config.modeler.id ||
    checked.modeler.revision !== snapshot.config.modeler.revision + 1 ||
    removeSystemIds.some((id) => (checked.modeler.systems ?? []).some((pin) => pin.id === id))
  )
    invalid(
      "INVALID_STORAGE_CONFIG",
      "The proposed repair must preserve model identity and advance its revision once.",
    );
  return contents;
}

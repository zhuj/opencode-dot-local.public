import { createHash } from "node:crypto";
import { FileStore, type ScanResult } from "../../lib/filesystem.ts";
import { isObjectHidden, OBJECT_LIFECYCLE_FIELDS } from "../../lib/object-visibility.ts";
import { projectSourceGraph } from "../../lib/source-graph.ts";
import type { FrameworkConfig, ReadDocument } from "../../lib/types.ts";
import { coreDefinitions, createCoreRegistry } from "../../registry.ts";
import { nativeDependencyDiscriminator, nativeEdgeId, nativeId } from "./source-identities.js";

type NodeState = "present" | "hidden";
type EdgeState = NodeState | "missing";
export interface DoctorNativeIssue {
  readonly code: string;
  readonly path?: string;
}
export interface DoctorNativeObservation {
  readonly nodes: Map<string, NodeState>;
  readonly edges: Map<string, EdgeState>;
  readonly complete: boolean;
  readonly fingerprint: string;
  readonly issues: readonly DoctorNativeIssue[];
  /** Work-item records still carrying legacy string[] relations.dependsOn. */
  readonly legacyNativeDependsOn: readonly {
    readonly id: string;
    readonly path: string;
    readonly checksum: string;
  }[];
}

const fingerprint = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

function unavailable(root: string | undefined, code: string): DoctorNativeObservation {
  return {
    nodes: new Map(),
    edges: new Map(),
    complete: false,
    fingerprint: fingerprint(["doctor-native/v1", root ?? null, code]),
    issues: [{ code }],
    legacyNativeDependsOn: [],
  };
}

/** Reveal identities only in this transient graph; authored lifecycle fields stay untouched. */
function unhidden(document: ReadDocument): ReadDocument {
  if (document.partial) {
    const object = { ...document.object };
    for (const field of OBJECT_LIFECYCLE_FIELDS) Reflect.deleteProperty(object, field);
    return { ...document, object };
  }
  const object = { ...document.object };
  for (const field of OBJECT_LIFECYCLE_FIELDS) Reflect.deleteProperty(object, field);
  return { ...document, object };
}

function observation(
  root: string,
  scan: ScanResult,
  signal?: AbortSignal,
): DoctorNativeObservation {
  const documents = [...scan.documents, ...(scan.conflictedDocuments ?? [])];
  const nodes = new Map<string, NodeState>();
  for (const document of documents) {
    const id = nativeId(document.type, document.object.id);
    // A conflicting visible copy cannot make an archived copy safe to discard.
    const hidden = isObjectHidden(document.object) || nodes.get(id) === "hidden";
    nodes.set(id, hidden ? "hidden" : "present");
  }
  const graph = projectSourceGraph(
    {
      ...scan,
      documents: scan.documents.map(unhidden),
      ...(scan.conflictedDocuments === undefined
        ? {}
        : {
            conflictedDocuments: scan.conflictedDocuments.map(unhidden),
          }),
    },
    coreDefinitions,
    signal,
  );
  const edges = new Map<string, EdgeState>();
  for (const source of graph.nodes) {
    const sourceState = nodes.get(nativeId(source.type, source.id));
    const dependencyOccurrences = new Map<string, number>();
    for (const reference of source.references) {
      const dependencyKey = `${reference.field}:${reference.target.type}:${reference.target.id.toLowerCase()}`;
      const dependencyOccurrence = dependencyOccurrences.get(dependencyKey) ?? 0;
      dependencyOccurrences.set(dependencyKey, dependencyOccurrence + 1);
      const targetState = nodes.get(nativeId(reference.target.type, reference.target.id));
      const id = nativeEdgeId(
        source.type,
        source.id,
        reference.field,
        reference.target.type,
        reference.target.id,
        reference.field === "dependencies"
          ? nativeDependencyDiscriminator(
              source.header,
              reference.target.type,
              reference.target.id,
              dependencyOccurrence,
            )
          : undefined,
      );
      const state =
        sourceState === "hidden" || targetState === "hidden"
          ? "hidden"
          : targetState === undefined
            ? "missing"
            : "present";
      edges.set(id, edges.get(id) === "hidden" ? "hidden" : state);
    }
  }
  const byIssue = new Map<string, DoctorNativeIssue>();
  const add = (issue: DoctorNativeIssue): void => {
    const item = { code: issue.code, ...(issue.path === undefined ? {} : { path: issue.path }) };
    byIssue.set(JSON.stringify([item.code, item.path ?? null]), item);
  };
  for (const issue of [...scan.issues, ...graph.issues]) add(issue);
  for (const document of documents)
    if (document.partial) add({ code: "NATIVE_SOURCE_PARTIAL", path: document.path });
  const complete =
    scan.complete &&
    scan.conflictedKeys.length === 0 &&
    graph.complete &&
    !documents.some((document) => document.partial) &&
    byIssue.size === 0;
  if (!complete && !byIssue.size) add({ code: "NATIVE_SOURCE_INCOMPLETE" });
  const issues = [...byIssue.values()].sort((left, right) =>
    JSON.stringify(left).localeCompare(JSON.stringify(right)),
  );
  const identities = documents
    .map((document) =>
      JSON.stringify([
        document.type,
        document.object.id,
        document.path,
        document.checksum,
        document.partial === true,
      ]),
    )
    .sort();
  const legacyNativeDependsOn = documents.flatMap((document) => {
    if (document.type !== "work_item") return [];
    const relations = (document.object as { relations?: unknown }).relations;
    if (!relations || typeof relations !== "object" || Array.isArray(relations)) return [];
    const dependsOn = (relations as Record<string, unknown>).dependsOn;
    return Array.isArray(dependsOn) && dependsOn.every((entry) => typeof entry === "string")
      ? [{ id: document.object.id, path: document.path, checksum: document.checksum }]
      : [];
  });
  return {
    nodes,
    edges,
    complete,
    issues,
    legacyNativeDependsOn,
    fingerprint: fingerprint([
      "doctor-native/v1",
      root,
      complete,
      identities,
      [...nodes].sort(([left], [right]) => left.localeCompare(right)),
      [...edges].sort(([left], [right]) => left.localeCompare(right)),
      issues,
    ]),
  };
}

/** Fresh source-only evidence. No schema directories, indexes, locks or source roots are created. */
export async function observeDoctorNative(
  config: FrameworkConfig | undefined,
  signal?: AbortSignal,
): Promise<DoctorNativeObservation> {
  signal?.throwIfAborted();
  if (config === undefined) return unavailable(undefined, "NATIVE_SOURCE_CONFIG_UNAVAILABLE");
  let reader: FileStore | undefined;
  let result: DoctorNativeObservation;
  try {
    reader = new FileStore(createCoreRegistry(), config, { access: "read-only" });
    await reader.initialize();
    signal?.throwIfAborted();
    result = observation(config.root, await reader.scan(undefined, signal), signal);
  } catch (error) {
    signal?.throwIfAborted();
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    result = unavailable(
      config.root,
      code === "ENOENT" ? "NATIVE_SOURCE_ROOT_MISSING" : "NATIVE_SOURCE_UNAVAILABLE",
    );
  } finally {
    try {
      await reader?.close();
    } catch {
      result = unavailable(config.root, "NATIVE_SOURCE_CLOSE_FAILED");
    }
  }
  signal?.throwIfAborted();
  return result;
}

import { createHash } from "node:crypto";
import { Schema } from "effect";
import type { ModelService } from "#diagram/service.js";
import { FrameworkError } from "../lib/errors.ts";
import type { ObjectFacade, SourceGraphNode } from "../lib/types.ts";
import type { FileBackend } from "../subsystems/file-tools.ts";
import { graphOwnedId, hasGraphAnnotations } from "../subsystems/knowledge-graph/source.ts";
import { isMemoryDefinition } from "../subsystems/memory/registry.ts";
import { objectReference, parseObjectReference } from "../subsystems/object-references.ts";
import type { AssertionValue, SemanticAssertion } from "../subsystems/semantics/contracts.ts";
import {
  exportSemanticJsonLd,
  exportSemanticShapes,
  isSemanticNamespace,
} from "../subsystems/semantics/export.ts";
import { semanticAssertionSchema } from "../subsystems/semantics/schemas.ts";
import { WorkIntentReferencesSchema } from "../subsystems/workflows/contracts.ts";
import {
  authoredPredicateId,
  buildSemanticCatalog,
  fieldPredicateId,
  type NativeSemanticDefinition,
  nativePredicateId,
  projectModelStatements,
  semanticFieldId,
  semanticPropertyValue,
  semanticStatementId,
} from "./semantic-catalog.ts";
import type {
  SemanticCatalog,
  SemanticCoverage,
  SemanticEnvelope,
  SemanticIssue,
  SemanticObject,
  SemanticPage,
  SemanticPredicate,
  SemanticProjection,
  SemanticQuery,
  SemanticStatement,
} from "./semantic-contracts.ts";
import { nativeSemanticDefinitions, SEMANTIC_NATIVE_FIELDS } from "./semantic-native.ts";
import type { StructreeObjectService } from "./structree-object-service.ts";

export const SEMANTIC_LIMITS = {
  page: 50,
  maxPage: 200,
  scan: 10_000,
  maxScan: 50_000,
  issues: 100,
  maxBytes: 512 * 1024,
  maximumBytes: 1024 * 1024,
  externalReads: 200,
} as const;
const scalar = (value: unknown): value is string | number | boolean =>
  typeof value === "string" ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value));
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const issue = (code: string, message: string, reference?: string): SemanticIssue => ({
  code,
  message,
  severity: "warning",
  ...(reference ? { reference } : {}),
});
const hash = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const byteSize = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength;
function bounded(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
  name: string,
): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved < min || resolved > max)
    throw new FrameworkError("SEMANTIC_INVALID_BOUND", `${name} must be ${min}..${max}.`);
  return resolved;
}
function reference(value: string) {
  const ref = parseObjectReference(value);
  if (!ref)
    throw new FrameworkError(
      "SEMANTIC_INVALID_REFERENCE",
      "Use a canonical dot-local object, memory or progress reference.",
    );
  return ref;
}
function sourceObject(node: SourceGraphNode, owner: string): SemanticObject {
  const value = objectReference(node);
  return {
    reference: value,
    kind: "object",
    type: node.type,
    id: node.id,
    label: String(node.header.title ?? node.header.name ?? node.id).slice(0, 256),
    origin: {
      owner,
      sourceKind: "native",
      sourceRef: value,
      path: node.source.path,
      checksum: node.source.checksum,
    },
  };
}
interface Observation extends SemanticProjection {
  scope: "native" | "model";
  observedAt: string;
  complete: boolean;
  catalog: SemanticCatalog;
  modelId?: string;
  maxScan: number;
  observationRevision: string;
  schemaDigest: string;
}
export interface SemanticServiceOptions {
  diagram?: () => Promise<ModelService>;
  objects?: StructreeObjectService;
  memory?: FileBackend;
  progress?: FileBackend;
}
export interface SemanticExportRequest extends SemanticQuery {
  format: "jsonld" | "shacl";
  namespace: string;
}

/** Application semantic reads compose existing source owners; no store or mutation API. */
export class SemanticService {
  readonly definitions: NativeSemanticDefinition[];
  private readonly nativeCatalog: SemanticCatalog;
  constructor(
    readonly facade: ObjectFacade,
    readonly options: SemanticServiceOptions = {},
  ) {
    this.definitions = nativeSemanticDefinitions(facade.definitions);
    this.nativeCatalog = buildSemanticCatalog(this.definitions);
  }
  private coverage(
    observation: Observation,
    returned: number,
    truncated = false,
  ): SemanticCoverage {
    return {
      scope: observation.scope,
      complete:
        observation.complete &&
        !observation.truncated &&
        !truncated &&
        observation.issues.length === 0,
      truncated: observation.truncated || truncated,
      inspected: observation.inspected,
      returned,
      issues: observation.issues.slice(0, SEMANTIC_LIMITS.issues),
      observedAt: observation.observedAt,
      sourceRead: "snapshot",
      maxScan: observation.maxScan,
      observationRevision: observation.observationRevision,
      schemaDigest: observation.schemaDigest,
      consistency: "non-transactional",
      ...(observation.modelId ? { modelId: observation.modelId } : {}),
    };
  }
  /** Bounds the complete structured envelope. MCP's duplicate text representation is separate. */
  private finish<T extends object>(
    data: T,
    coverage: SemanticCoverage,
    maxBytes?: number,
    remove?: () => boolean,
  ): SemanticEnvelope<T> {
    coverage.maxBytes = bounded(
      maxBytes,
      SEMANTIC_LIMITS.maxBytes,
      4096,
      SEMANTIC_LIMITS.maximumBytes,
      "maxBytes",
    );
    const result: SemanticEnvelope<T> = { schemaVersion: 1, data, coverage };
    if (byteSize(result) <= coverage.maxBytes) return result;
    coverage.complete = false;
    coverage.truncated = true;
    coverage.issues.unshift(
      issue(
        "SEMANTIC_BYTE_LIMIT",
        "The structured envelope reached maxBytes. Whole records were omitted; increase the budget or narrow the request. The MCP text copy is not included in this budget.",
      ),
    );
    while (byteSize(result) > coverage.maxBytes && coverage.issues.length > 1)
      coverage.issues.pop();
    while (byteSize(result) > coverage.maxBytes && remove?.()) {
      /* Preserve each remaining record intact. */
    }
    if (byteSize(result) > coverage.maxBytes)
      throw new FrameworkError(
        "SEMANTIC_ITEM_EXCEEDS_BUDGET",
        "The requested record cannot fit in maxBytes; increase the budget.",
      );
    return result;
  }
  private addAssertions(
    projection: SemanticProjection,
    owner: SemanticObject,
    values: unknown,
    maximum: number,
  ): void {
    if (!Array.isArray(values)) return;
    for (const value of values) {
      const parsed = semanticAssertionSchema.safeParse(value);
      if (!parsed.success) {
        projection.issues.push({
          ...issue(
            "SEMANTIC_ASSERTION_INVALID",
            "A source assertion is invalid and was not projected.",
            owner.reference,
          ),
          severity: "error",
        });
        continue;
      }
      if (projection.statements.length >= maximum) {
        projection.truncated = true;
        break;
      }
      const assertion = parsed.data as SemanticAssertion;
      projection.statements.push({
        ...assertion,
        id: `${owner.reference}#assertion=${encodeURIComponent(assertion.id)}`,
        origin: { ...owner.origin, fieldPath: `assertions.${assertion.id}` },
      });
    }
  }
  private async observe(input: SemanticPage = {}, signal?: AbortSignal): Promise<Observation> {
    const maximum = bounded(
      input.maxScan,
      SEMANTIC_LIMITS.scan,
      1,
      SEMANTIC_LIMITS.maxScan,
      "maxScan",
    );
    signal?.throwIfAborted();
    if (input.modelId) {
      if (!this.options.diagram)
        throw new FrameworkError(
          "SEMANTIC_MODEL_UNAVAILABLE",
          "This host exposes native sources only; modeled scope is unavailable.",
        );
      const service = await this.options.diagram();
      signal?.throwIfAborted();
      const snapshot = await service.getModel(input.modelId);
      signal?.throwIfAborted();
      const profile = service.getModelProfile(snapshot.document),
        projection = projectModelStatements(snapshot.document, profile, maximum);
      for (const diagnostic of service.storageIssues().slice(0, SEMANTIC_LIMITS.issues))
        projection.issues.push({
          code: diagnostic.code,
          message: diagnostic.message.slice(0, 1024),
          severity: diagnostic.severity === "error" ? "error" : "warning",
        });
      // Memory assertions remain in their exact native owner. Read only owners present in this model.
      const memories = projection.objects.filter(
        (object) => object.origin.sourceKind === "native" && object.type === "memory",
      );
      for (const owner of memories.slice(0, SEMANTIC_LIMITS.externalReads)) {
        signal?.throwIfAborted();
        if (!this.options.objects) {
          projection.issues.push(
            issue(
              "SEMANTIC_SOURCE_DETAIL_UNAVAILABLE",
              "Native assertion details require the canonical source adapter.",
              owner.reference,
            ),
          );
          break;
        }
        try {
          const value = await this.options.objects.get(
            { type: "memory", id: owner.id },
            { storageId: input.modelId },
          );
          signal?.throwIfAborted();
          if (
            value.source.partial ||
            (owner.origin.checksum && owner.origin.checksum !== value.source.checksum)
          ) {
            projection.issues.push(
              issue(
                "SEMANTIC_SOURCE_CHANGED",
                "The memory source is partial or changed after the model observation; its assertions were not combined.",
                owner.reference,
              ),
            );
            continue;
          }
          this.addAssertions(projection, owner, value.source.object.assertions, maximum);
        } catch (error) {
          signal?.throwIfAborted();
          projection.issues.push(
            issue(
              "SEMANTIC_SOURCE_DETAIL_UNAVAILABLE",
              error instanceof Error
                ? error.message.slice(0, 512)
                : "The assertion source could not be read.",
              owner.reference,
            ),
          );
        }
      }
      if (memories.length > SEMANTIC_LIMITS.externalReads) {
        projection.truncated = true;
        projection.issues.push(
          issue(
            "SEMANTIC_SOURCE_DETAIL_LIMIT",
            "Native memory assertion detail reads reached the per-request bound.",
          ),
        );
      }
      const catalog = buildSemanticCatalog(this.definitions, [profile], service.profiles());
      return {
        ...projection,
        scope: "model",
        modelId: input.modelId,
        observedAt: new Date().toISOString(),
        complete: projection.issues.length === 0,
        catalog,
        maxScan: maximum,
        observationRevision: snapshot.checksum,
        schemaDigest: hash({ definitions: this.definitions, profile }),
      };
    }
    if (!this.facade.sourceGraph)
      throw new FrameworkError(
        "SEMANTIC_SOURCE_UNAVAILABLE",
        "This host has no source-graph reader.",
      );
    const snapshot = await this.facade.sourceGraph(signal);
    signal?.throwIfAborted();
    const owners = new Map(this.definitions.map((definition) => [definition.name, definition]));
    const annotations = new Set(
      this.facade.definitions.filter(hasGraphAnnotations).map((definition) => definition.name),
    );
    const memory = this.facade.definitions.some(isMemoryDefinition);
    const counts = new Map<string, number>(),
      nodes = new Map<string, SourceGraphNode>();
    for (const node of snapshot.nodes) {
      const key = JSON.stringify([node.type, node.id]);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      nodes.set(key, node);
    }
    const projection: SemanticProjection = {
      objects: [],
      statements: [],
      issues: snapshot.issues
        .slice(0, 100)
        .map((value) =>
          issue(
            value.code,
            "Source observation reported an issue; inspect its source diagnostics.",
          ),
        ),
      inspected: 0,
      truncated: snapshot.nodes.length > maximum,
    };
    const add = (statement: SemanticStatement) => {
      if (projection.statements.length >= maximum) {
        projection.truncated = true;
        return;
      }
      projection.statements.push(statement);
    };
    const owned = (node: SourceGraphNode | undefined) => {
      if (
        !memory ||
        node?.type !== "memory" ||
        !record(node.header.knowledgeGraph) ||
        !record(node.header.knowledgeGraph.entity)
      )
        return;
      const entity = node.header.knowledgeGraph.entity;
      if (typeof entity.name === "string" && node.id === graphOwnedId(entity.name)) return entity;
      return;
    };
    for (const node of snapshot.nodes.slice(0, maximum)) {
      signal?.throwIfAborted();
      projection.inspected++;
      const definition = owners.get(node.type);
      if (!definition) continue;
      const uri = objectReference(node);
      if (node.partial || (counts.get(JSON.stringify([node.type, node.id])) ?? 0) > 1) {
        projection.issues.push(
          issue(
            "SEMANTIC_SOURCE_PARTIAL",
            "Partial or ambiguous source cannot establish semantic statements.",
            uri,
          ),
        );
        continue;
      }
      const object = sourceObject(node, definition.group);
      projection.objects.push(object);
      for (const relation of node.references) {
        const predicate = nativePredicateId(node.type, relation.field),
          value: AssertionValue = {
            kind: "reference",
            reference: objectReference(relation.target),
          };
        add({
          id: semanticStatementId(uri, predicate, value),
          subject: uri,
          predicate,
          object: value,
          origin: { ...object.origin, fieldPath: `relations.${relation.field}` },
        });
      }
      if (node.type === "work_item" && definition.group === "progress") {
        const refs = node.header.intentRefs;
        if (refs !== undefined && !Schema.is(WorkIntentReferencesSchema)(refs))
          projection.issues.push(
            issue("SEMANTIC_INTENT_INVALID", "Invalid work intent references were excluded.", uri),
          );
        else
          for (const ref of (refs ?? []) as typeof WorkIntentReferencesSchema.Type) {
            // Modeled node/edge IDs are scoped by target.modelId, while the
            // canonical URI and AssertionValue carry no model address. Emitting
            // that URI here would conflate isolated same-ID targets and could
            // resolve one through the primary model. The model-scoped projection
            // admits its observed local links; cross-model traceability remains
            // available from the work owner without inventing a global fact.
            if (/^(?:node|edge):/.test(ref.target.type)) {
              projection.issues.push(
                issue(
                  "SEMANTIC_INTENT_MODEL_SCOPE_REQUIRED",
                  `Intent ${ref.id} targets ${ref.target.type}/${ref.target.id} in model ${ref.target.modelId}; it was excluded from the unscoped semantic projection. Use a model-scoped query for local links or progress_traceability for the full addressed intent.`,
                  uri,
                ),
              );
              continue;
            }
            const target =
              ref.target.type === "view" && ref.target.modelId
                ? {
                    type: "node:universal:view",
                    id: `view-${hash(["view", ref.target.modelId, ref.target.id]).slice(0, 40)}`,
                  }
                : ref.target;
            const predicate = nativePredicateId("work_item", `intentRefs.${ref.role}`);
            const value: AssertionValue = { kind: "reference", reference: objectReference(target) };
            add({
              id: semanticStatementId(uri, predicate, value),
              subject: uri,
              predicate,
              object: value,
              origin: {
                ...object.origin,
                fieldPath: `intentRefs.${ref.id}`,
              },
            });
          }
        if (record(node.header.task))
          for (const [field, type] of [
            ["queueId", "task_queue"],
            ["requiresToFinish", "work_item"],
            ["relatesTo", "work_item"],
          ] as const) {
            const raw = node.header.task[field],
              values = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw : [];
            for (const id of values)
              if (typeof id === "string") {
                const predicate = nativePredicateId("work_item", `task.${field}`),
                  value: AssertionValue = {
                    kind: "reference",
                    reference: objectReference({ type, id }),
                  };
                add({
                  id: semanticStatementId(uri, predicate, value),
                  subject: uri,
                  predicate,
                  object: value,
                  origin: { ...object.origin, fieldPath: `task.${field}` },
                });
              }
          }
      }
      for (const field of SEMANTIC_NATIVE_FIELDS) {
        const value = node.header[field];
        if (!scalar(value)) continue;
        const predicate = fieldPredicateId(node.type, field),
          target = semanticPropertyValue(value, definition.properties?.[field]);
        add({
          id: semanticFieldId(uri, predicate),
          subject: uri,
          predicate,
          object: target,
          origin: { ...object.origin, fieldPath: field },
        });
      }
      const graph = node.header.knowledgeGraph;
      if (
        annotations.has(node.type) &&
        !(owned(node) && node.header.retiredAt !== null) &&
        record(graph) &&
        Array.isArray(graph.relations)
      )
        for (const relation of graph.relations) {
          if (
            !record(relation) ||
            typeof relation.relationType !== "string" ||
            !record(relation.target) ||
            typeof relation.target.type !== "string" ||
            typeof relation.target.id !== "string"
          )
            continue;
          const target = nodes.get(JSON.stringify([relation.target.type, relation.target.id]));
          if (
            relation.target.instance !== owned(target)?.instance ||
            (target && owned(target) && target.header.retiredAt !== null)
          ) {
            projection.issues.push(
              issue(
                "SEMANTIC_TARGET_INSTANCE_MISMATCH",
                "A generic relation's target instance is retired or unavailable.",
                uri,
              ),
            );
            continue;
          }
          try {
            const value: AssertionValue = {
                kind: "reference",
                reference: objectReference({ type: relation.target.type, id: relation.target.id }),
              },
              predicate = authoredPredicateId(relation.relationType);
            add({
              id: semanticStatementId(uri, predicate, value),
              subject: uri,
              predicate,
              object: value,
              origin: { ...object.origin, fieldPath: "knowledgeGraph.relations" },
            });
          } catch {
            projection.issues.push(
              issue(
                "SEMANTIC_INVALID_REFERENCE",
                "An authored relationship has an invalid canonical target.",
                uri,
              ),
            );
          }
        }
      if (memory && node.type === "memory")
        this.addAssertions(projection, object, node.header.assertions, maximum);
    }
    if (!snapshot.complete)
      projection.issues.push(
        issue(
          "SEMANTIC_SOURCE_INCOMPLETE",
          "The source observation is incomplete; absence cannot establish falsity.",
        ),
      );
    if (projection.truncated)
      projection.issues.push(
        issue(
          "SEMANTIC_SCAN_LIMIT",
          "maxScan bounds inspected snapshot records and projected statements. The owning reader acquired its source snapshot before this projection bound.",
        ),
      );
    // Resolve only explicitly referenced external authorities. No traversal or graph copy.
    const external = new Set(
      projection.statements
        .flatMap((statement) => [
          statement.subject,
          ...(statement.object.kind === "reference" ? [statement.object.reference] : []),
        ])
        .filter((value) => {
          const ref = parseObjectReference(value);
          return ref && (ref.kind !== "object" || /^(?:node|edge):/.test(ref.type));
        }),
    );
    for (const uri of [...external].slice(0, SEMANTIC_LIMITS.externalReads)) {
      const resolved = await this.resolve({ reference: uri }, signal);
      if (resolved.data.object) projection.objects.push(resolved.data.object);
      else projection.issues.push(...resolved.coverage.issues);
    }
    if (external.size > SEMANTIC_LIMITS.externalReads) {
      projection.truncated = true;
      projection.issues.push(
        issue(
          "SEMANTIC_EXTERNAL_READ_LIMIT",
          "Referenced external source reads reached the per-request bound.",
        ),
      );
    }
    projection.issues = projection.issues.slice(0, 100);
    return {
      ...projection,
      scope: "native",
      observedAt: snapshot.observedAt,
      complete: snapshot.complete,
      catalog: this.nativeCatalog,
      maxScan: maximum,
      observationRevision: hash(
        snapshot.nodes
          .map((node) => [node.type, node.id, node.source.path, node.source.checksum, node.partial])
          .sort(),
      ),
      schemaDigest: hash(this.definitions),
    };
  }
  async catalog(
    input: SemanticPage & {
      kind?: "all" | "types" | "predicates" | "subsystems";
      query?: string;
    } = {},
    signal?: AbortSignal,
  ) {
    const observation = input.modelId ? await this.observe(input, signal) : undefined,
      catalog = observation?.catalog ?? this.nativeCatalog;
    const kind = input.kind ?? "all",
      query = input.query?.toLowerCase();
    const entries = [
      ...(kind === "all" || kind === "subsystems"
        ? catalog.subsystems.map((value) => ({ entryKind: "subsystem" as const, ...value }))
        : []),
      ...(kind === "all" || kind === "types"
        ? catalog.types.map((value) => ({ entryKind: "type" as const, ...value }))
        : []),
      ...(kind === "all" || kind === "predicates"
        ? catalog.predicates.map((value) => ({ entryKind: "predicate" as const, ...value }))
        : []),
    ].filter((value) => !query || JSON.stringify(value).toLowerCase().includes(query));
    const offset = bounded(input.offset, 0, 0, 100_000, "offset"),
      limit = bounded(input.limit, SEMANTIC_LIMITS.page, 1, SEMANTIC_LIMITS.maxPage, "limit");
    const selected = entries.slice(offset, offset + limit),
      hasMore = offset + selected.length < entries.length;
    const coverage: SemanticCoverage = {
      scope: "catalog",
      complete: !hasMore,
      truncated: hasMore,
      inspected: entries.length,
      returned: selected.length,
      issues: [],
      observedAt: new Date().toISOString(),
      sourceRead: observation ? "snapshot" : "catalog",
      schemaDigest: observation?.schemaDigest ?? hash(this.definitions),
      ...(observation
        ? { modelId: input.modelId, observationRevision: observation.observationRevision }
        : {}),
      ...(hasMore ? { nextOffset: offset + selected.length } : {}),
    };
    return this.finish(
      { entries: selected, total: entries.length, offset, limit },
      coverage,
      input.maxBytes,
      () => {
        if (!selected.length) return false;
        selected.pop();
        coverage.returned = selected.length;
        if (selected.length) coverage.nextOffset = offset + selected.length;
        else delete coverage.nextOffset;
        return true;
      },
    );
  }
  async resolve(
    input: { reference: string; modelId?: string; maxBytes?: number },
    signal?: AbortSignal,
  ): Promise<SemanticEnvelope<{ object: SemanticObject | null }>> {
    const ref = reference(input.reference);
    signal?.throwIfAborted();
    if (input.modelId) {
      const observation = await this.observe(
          { modelId: input.modelId, maxScan: SEMANTIC_LIMITS.maxScan },
          signal,
        ),
        object = observation.objects.find((value) => value.reference === input.reference) ?? null;
      return this.finish({ object }, this.coverage(observation, object ? 1 : 0), input.maxBytes);
    }
    const coverage: SemanticCoverage = {
      scope: "native",
      complete: true,
      truncated: false,
      inspected: 0,
      returned: 0,
      observedAt: new Date().toISOString(),
      issues: [],
      sourceRead: "direct",
      consistency: "non-transactional",
    };
    const unavailable = (code: string, message: string) => {
      coverage.complete = false;
      coverage.issues.push(issue(code, message, input.reference));
      return this.finish({ object: null }, coverage, input.maxBytes);
    };
    if (ref.kind !== "object") {
      const read = this.options[ref.kind]?.read;
      if (!read)
        return unavailable(
          "SEMANTIC_SOURCE_UNAVAILABLE",
          `The isolated ${ref.kind} source reader is unavailable in this host.`,
        );
      try {
        const value = await read(ref.id);
        signal?.throwIfAborted();
        if (!record(value) || typeof value.checksum !== "string")
          return unavailable(
            "SEMANTIC_SOURCE_PARTIAL",
            "The isolated source returned no verified identity.",
          );
        const object: SemanticObject = {
          reference: input.reference,
          kind: "object",
          type: `${ref.kind}-files`,
          id: ref.id,
          label: String(value.title ?? ref.id).slice(0, 256),
          origin: {
            owner: `${ref.kind}-files`,
            sourceKind: "native",
            sourceRef: input.reference,
            checksum: value.checksum,
            ...(typeof value.path === "string" ? { path: value.path } : {}),
          },
        };
        coverage.inspected = 1;
        coverage.returned = 1;
        coverage.observationRevision = value.checksum;
        return this.finish({ object }, coverage, input.maxBytes);
      } catch (error) {
        signal?.throwIfAborted();
        return unavailable(
          "SEMANTIC_TARGET_UNRESOLVED",
          error instanceof Error
            ? error.message.slice(0, 512)
            : "The isolated source could not be resolved.",
        );
      }
    }
    if (/^(?:node|edge):/.test(ref.type)) {
      if (!this.options.objects)
        return unavailable(
          "SEMANTIC_MODEL_UNAVAILABLE",
          "The modeled source reader is unavailable in this host.",
        );
      try {
        const resolved = await this.options.objects.get(ref);
        signal?.throwIfAborted();
        const source = resolved.source;
        if (source.partial)
          return unavailable("SEMANTIC_SOURCE_PARTIAL", "The modeled source is partial.");
        const object: SemanticObject = {
          reference: input.reference,
          kind: ref.type.startsWith("edge:") ? "edge" : "node",
          type: ref.type.slice(ref.type.indexOf(":") + 1),
          id: ref.id,
          label: String(source.object.label ?? source.object.name ?? source.id).slice(0, 256),
          origin: {
            owner: ref.type.split(":")[1] ?? "objects",
            sourceKind: "modeled",
            sourceRef: input.reference,
            path: source.path,
            checksum: source.checksum,
          },
        };
        coverage.inspected = 1;
        coverage.returned = 1;
        coverage.observationRevision = source.checksum;
        return this.finish({ object }, coverage, input.maxBytes);
      } catch (error) {
        signal?.throwIfAborted();
        return unavailable(
          "SEMANTIC_TARGET_UNRESOLVED",
          error instanceof Error
            ? error.message.slice(0, 512)
            : "The modeled source could not be resolved.",
        );
      }
    }
    const definition = this.definitions.find((value) => value.name === ref.type);
    if (!definition)
      throw new FrameworkError("UNKNOWN_SOURCE_TYPE", "The native type is not registered.");
    const source = await this.facade.get(ref.type, ref.id, signal);
    if (source.partial === true || source.assurance?.complete === false)
      return unavailable("SEMANTIC_SOURCE_PARTIAL", "The source is partial or ambiguous.");
    const object = sourceObject(
      {
        type: ref.type,
        id: ref.id,
        header: source.object as unknown as Record<string, unknown>,
        source: { path: source.path, checksum: source.checksum },
        partial: false,
        references: [],
      },
      definition.group,
    );
    coverage.inspected = 1;
    coverage.returned = 1;
    coverage.observationRevision = source.checksum;
    coverage.schemaDigest = hash(definition);
    return this.finish({ object }, coverage, input.maxBytes);
  }
  private selected(observation: Observation, input: SemanticQuery): SemanticStatement[] {
    if (input.subject) reference(input.subject);
    if (input.object) reference(input.object);
    const review = input.reviewState ?? "current";
    return observation.statements.filter((value) => {
      const state = value.annotation?.reviewState;
      const visible =
        review === "all" ||
        (review === "current"
          ? !["superseded", "retracted"].includes(state ?? "")
          : review === "unreviewed"
            ? state === undefined
            : state === review);
      return (
        visible &&
        (!input.subject || value.subject === input.subject) &&
        (!input.predicate || value.predicate === input.predicate) &&
        (!input.object ||
          (value.object.kind === "reference" && value.object.reference === input.object)) &&
        (input.includeLiterals !== false || value.object.kind === "reference") &&
        (input.includeDerived === true || value.annotation?.origin !== "inferred")
      );
    });
  }
  async query(input: SemanticQuery = {}, signal?: AbortSignal) {
    const observation = await this.observe(input, signal),
      matches = this.selected(observation, input);
    const offset = bounded(input.offset, 0, 0, 100_000, "offset"),
      limit = bounded(input.limit, SEMANTIC_LIMITS.page, 1, SEMANTIC_LIMITS.maxPage, "limit"),
      statements = matches.slice(offset, offset + limit);
    const coverage = this.coverage(
      observation,
      statements.length,
      offset + statements.length < matches.length,
    );
    if (offset + statements.length < matches.length)
      coverage.nextOffset = offset + statements.length;
    return this.finish(
      {
        statements,
        offset,
        limit,
        observedMatches: matches.length,
        selection: {
          includeDerived: input.includeDerived ?? false,
          reviewState: input.reviewState ?? "current",
        },
      },
      coverage,
      input.maxBytes,
      () => {
        if (!statements.length) return false;
        statements.pop();
        coverage.returned = statements.length;
        if (statements.length) coverage.nextOffset = offset + statements.length;
        else delete coverage.nextOffset;
        return true;
      },
    );
  }
  async explain(input: SemanticPage & { statementId: string }, signal?: AbortSignal) {
    const observation = await this.observe(input, signal),
      statement = observation.statements.find((value) => value.id === input.statementId) ?? null;
    const registered = statement
      ? (observation.catalog.predicates.find((value) => value.id === statement.predicate) ?? null)
      : null;
    const predicate: SemanticPredicate | null =
      registered ??
      (statement
        ? {
            id: statement.predicate,
            label: statement.predicate,
            owner: statement.origin.owner,
            kind: "authored",
            domain: [],
            range: [],
            description:
              "Authored predicate observed in a source assertion; no registered domain, range or entailment is implied.",
          }
        : null);
    const data = {
      statement,
      predicate,
      found: statement !== null,
      registeredPredicate: registered !== null,
      interpretation:
        "A source assertion is not a proof of acceptance or truth. This projection performs no inference.",
    };
    const coverage = this.coverage(observation, statement ? 1 : 0);
    return this.finish(data, coverage, input.maxBytes, () => {
      if (data.predicate) {
        data.predicate = null;
        return true;
      }
      if (data.statement) {
        data.statement = null;
        coverage.returned = 0;
        return true;
      }
      return false;
    });
  }
  async validate(input: SemanticPage = {}, signal?: AbortSignal) {
    const observation = await this.observe(input, signal),
      refs = new Set(observation.objects.map((value) => value.reference)),
      findings = [...observation.issues];
    for (const statement of observation.statements) {
      signal?.throwIfAborted();
      for (const uri of [
        statement.subject,
        ...(statement.object.kind === "reference" ? [statement.object.reference] : []),
      ]) {
        if (refs.has(uri)) continue;
        const parsed = parseObjectReference(uri),
          definitelyMissing =
            !!parsed &&
            parsed.kind === "object" &&
            !/^(?:node|edge):/.test(parsed.type) &&
            observation.complete &&
            !observation.truncated;
        findings.push({
          ...issue(
            parsed ? "SEMANTIC_TARGET_UNRESOLVED" : "SEMANTIC_INVALID_REFERENCE",
            parsed
              ? "An assertion endpoint is unavailable in the selected scope."
              : "An assertion endpoint is not a canonical reference.",
            uri,
          ),
          severity: !parsed || definitelyMissing ? "error" : "warning",
          statementId: statement.id,
        });
        if (findings.length >= 100) break;
      }
      if (findings.length >= 100) break;
    }
    const coverage = this.coverage(
      { ...observation, issues: findings.slice(0, 100) },
      Math.min(findings.length, 100),
    );
    const data = {
      valid: findings.some((value) => value.severity === "error")
        ? false
        : coverage.complete
          ? true
          : null,
      issues: findings.slice(0, 100),
      reasoning: "none",
      checks: ["source-completeness", "canonical-references", "endpoint-resolution"],
    };
    return this.finish(data, coverage, input.maxBytes, () => {
      if (!data.issues.length) return false;
      data.issues.pop();
      coverage.returned = data.issues.length;
      return true;
    });
  }
  async export(input: SemanticExportRequest, signal?: AbortSignal) {
    if (!isSemanticNamespace(input.namespace))
      throw new FrameworkError(
        "SEMANTIC_INVALID_NAMESPACE",
        "Supply an absolute HTTP(S) or urn workspace namespace without a fragment.",
      );
    const observation =
      input.format === "jsonld" || input.modelId ? await this.observe(input, signal) : undefined;
    const offset = bounded(input.offset, 0, 0, 100_000, "offset"),
      limit = bounded(input.limit, SEMANTIC_LIMITS.page, 1, SEMANTIC_LIMITS.maxPage, "limit");
    if (input.format === "shacl") {
      const catalog = observation?.catalog ?? this.nativeCatalog,
        types = catalog.types.slice(offset, offset + limit);
      const document = () =>
        exportSemanticShapes(
          {
            types,
            predicates: catalog.predicates.filter((predicate) =>
              predicate.domain.some((id) => types.some((type) => type.id === id)),
            ),
          },
          { namespace: input.namespace },
        );
      const more = offset + types.length < catalog.types.length,
        coverage: SemanticCoverage = {
          scope: "catalog",
          complete: !more,
          truncated: more,
          inspected: catalog.types.length,
          returned: types.length,
          issues: [],
          observedAt: new Date().toISOString(),
          sourceRead: observation ? "snapshot" : "catalog",
          schemaDigest: observation?.schemaDigest ?? hash(this.definitions),
          ...(input.modelId ? { modelId: input.modelId } : {}),
          ...(more ? { nextOffset: offset + types.length } : {}),
        };
      const data = {
        format: input.format,
        namespace: input.namespace,
        document: document(),
        offset,
        limit,
        totalTypes: catalog.types.length,
      };
      coverage.workspaceNamespace = input.namespace;
      return this.finish(data, coverage, input.maxBytes, () => {
        if (!types.length) return false;
        types.pop();
        data.document = document();
        coverage.returned = types.length;
        if (types.length) coverage.nextOffset = offset + types.length;
        else delete coverage.nextOffset;
        return true;
      });
    }
    if (!observation)
      throw new FrameworkError(
        "SEMANTIC_SOURCE_UNAVAILABLE",
        "The source observation is unavailable.",
      );
    const current = observation,
      matches = this.selected(current, input),
      statements = matches.slice(offset, offset + limit);
    const document = () => {
      const refs = new Set(
        statements.flatMap((statement) => [
          statement.subject,
          ...(statement.object.kind === "reference" ? [statement.object.reference] : []),
        ]),
      );
      return exportSemanticJsonLd(statements, {
        namespace: input.namespace,
        objects: current.objects.filter((object) => refs.has(object.reference)),
      });
    };
    const coverage = this.coverage(
      current,
      statements.length,
      offset + statements.length < matches.length,
    );
    coverage.workspaceNamespace = input.namespace;
    if (offset + statements.length < matches.length)
      coverage.nextOffset = offset + statements.length;
    const data = {
      format: input.format,
      namespace: input.namespace,
      document: document(),
      offset,
      limit,
      observedMatches: matches.length,
    };
    return this.finish(data, coverage, input.maxBytes, () => {
      if (!statements.length) return false;
      statements.pop();
      data.document = document();
      coverage.returned = statements.length;
      if (statements.length) coverage.nextOffset = offset + statements.length;
      else delete coverage.nextOffset;
      return true;
    });
  }
}

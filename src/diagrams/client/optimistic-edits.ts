import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import {
  hasComparableProjectionOrder,
  isOlderSnapshot,
  snapshotPublicationKey,
} from "../snapshot-order.js";
import {
  type OptimisticAffected,
  type OptimisticGuard,
  type OptimisticProjection,
  optimisticGuardChangeExplained,
  optimisticGuardsMatch,
  optimisticPathsOverlap,
  optimisticValueAt,
  optimisticValuesEqual,
  projectOptimisticOperations,
} from "./optimistic-projection.js";

export type OptimisticStatus =
  | "queued"
  | "sending"
  | "uncertain"
  | "conflict"
  | "blocked"
  | "failed";
export interface OptimisticMark {
  status: OptimisticStatus;
  mutationIds: readonly string[];
  message?: string;
}
export interface OptimisticMarks {
  entities: ReadonlyMap<string, OptimisticMark>;
  relationships: ReadonlyMap<string, OptimisticMark>;
  occurrences: ReadonlyMap<string, ReadonlyMap<string, OptimisticMark>>;
  views: ReadonlyMap<string, OptimisticMark>;
}
export interface OptimisticEdit {
  readonly id: string;
  readonly operations: readonly Operation[];
  readonly status: OptimisticStatus;
  readonly error?: string;
  readonly dependsOn: readonly string[];
  readonly affected: OptimisticAffected;
}
export interface OptimisticWorkingState {
  snapshot: ModelSnapshot;
  /** A client-only presentation sequence; never an authoritative source/index version. */
  generation: number;
  pending: readonly OptimisticEdit[];
  marks: OptimisticMarks;
}
export interface OptimisticEditsOptions {
  snapshot: ModelSnapshot;
  profile?: Profile;
  maxPending?: number;
  maxIssues?: number;
  maxOperations?: number;
}
export interface PreparedOptimisticEdit {
  snapshot: ModelSnapshot;
  operations: Operation[];
}

type Phase = "queued" | "sending" | "uncertain" | "failed";
interface Layer {
  id: string;
  operations: Operation[];
  phase: Phase;
  error?: string;
  conflict?: string;
  blocked?: string;
  forcedDependencies: string[];
  dependsOn: string[];
  affected: OptimisticAffected;
  guards: readonly OptimisticGuard[];
  writes: readonly (readonly string[])[];
  intentWrites: readonly (readonly string[])[];
  admittedObservation: number;
  sentObservation?: number;
}

const priority: Record<OptimisticStatus, number> = {
  queued: 1,
  sending: 2,
  blocked: 3,
  uncertain: 4,
  failed: 5,
  conflict: 6,
};
const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Ordered optimistic intent over one confirmed source snapshot. Admission and publication
 * are synchronous; transport is deliberately owned by the caller. A slow/failed request
 * never turns this store into a global editor lock. There is at most one sending request,
 * but independent queued edits may pass an unresolved/failed mutation after a fresh read.
 */
export class OptimisticEdits {
  private confirmedSnapshot: ModelSnapshot;
  private working: ModelSnapshot;
  private layers: Layer[] = [];
  private settled = new Set<string>();
  private generation = 0;
  private confirmedObservation = 0;
  private localDocuments = new WeakSet<ModelSnapshot["document"]>();
  private publication: OptimisticWorkingState;
  private readonly maxPending: number;
  private readonly maxIssues: number;
  private readonly maxOperations: number;
  private profile?: Profile;
  constructor(options: OptimisticEditsOptions) {
    this.confirmedSnapshot = options.snapshot;
    this.working = options.snapshot;
    this.profile = options.profile;
    this.maxPending = options.maxPending ?? 256;
    this.maxIssues = options.maxIssues ?? 64;
    this.maxOperations = options.maxOperations ?? 10000;
    if (
      !Number.isInteger(this.maxPending) ||
      this.maxPending < 1 ||
      !Number.isInteger(this.maxIssues) ||
      this.maxIssues < 0 ||
      !Number.isInteger(this.maxOperations) ||
      this.maxOperations < 1
    )
      throw new Error(
        "Optimistic queue limits must be finite positive integers (maxIssues may be zero).",
      );
    this.publication = { snapshot: this.working, generation: 0, pending: [], marks: this.marks() };
  }
  get confirmed(): ModelSnapshot {
    return this.confirmedSnapshot;
  }
  get state(): OptimisticWorkingState {
    return this.publication;
  }
  get size(): number {
    return this.layers.filter((layer) => layer.phase !== "failed").length;
  }
  get(id: string): OptimisticEdit | undefined {
    const layer = this.layers.find((layer) => layer.id === id);
    return layer ? this.entry(layer) : undefined;
  }
  enqueue(id: string, operations: readonly Operation[]): OptimisticEdit {
    return this.admit(id, operations, []);
  }
  /** Undo of an already dispatched edit is another guarded edit, never cancellation of a write in flight. */
  compensate(originalId: string, id: string, operations: readonly Operation[]): OptimisticEdit {
    const original = this.layers.find((layer) => layer.id === originalId);
    return this.admit(id, operations, original && original.phase !== "failed" ? [originalId] : []);
  }
  private admit(
    id: string,
    operations: readonly Operation[],
    forcedDependencies: string[],
  ): OptimisticEdit {
    if (!id || this.layers.some((layer) => layer.id === id) || this.settled.has(id))
      throw new Error(`Mutation ID "${id}" was already used or is empty.`);
    if (this.size >= this.maxPending)
      throw new Error(
        `The pending edit queue is full (${this.maxPending}). Wait for a request to finish or resolve a sync issue.`,
      );
    if (!operations.length || operations.length > this.maxOperations)
      throw new Error(`An edit must contain between 1 and ${this.maxOperations} operations.`);
    // Clone only the admitted intent. Retaining whole base documents per layer causes an
    // otherwise small edit queue to retain hundreds of copies of large model maps.
    const admitted = structuredClone(operations) as Operation[];
    const projection = projectOptimisticOperations(this.working.document, admitted, this.profile);
    const layer: Layer = {
      id,
      operations: admitted,
      phase: "queued",
      forcedDependencies,
      dependsOn: [],
      affected: projection.affected,
      guards: projection.guards,
      writes: projection.writes,
      intentWrites: projection.writes,
      admittedObservation: this.confirmedObservation,
    };
    layer.dependsOn = this.dependencies(layer, this.layers);
    this.dependencyIssue(layer);
    this.layers.push(layer);
    this.working = { ...this.confirmedSnapshot, document: projection.document };
    this.localDocuments.add(projection.document);
    this.publish();
    return this.entry(layer);
  }
  /** Returns true confirmed metadata, never a speculative document/revision, for the guarded write. */
  prepare(id: string): PreparedOptimisticEdit | undefined {
    const layer = this.layers.find((layer) => layer.id === id);
    if (
      !layer ||
      this.status(layer) !== "queued" ||
      this.layers.some((other) => other.phase === "sending")
    )
      return undefined;
    if (
      layer.dependsOn.some((dependency) =>
        this.layers.some((other) => other.id === dependency && other.phase !== "failed"),
      )
    )
      return undefined;
    if (!optimisticGuardsMatch(this.confirmedSnapshot.document, layer.guards)) {
      layer.conflict =
        "This edit touches data changed by another operation. Review it before sending.";
      this.publish();
      return undefined;
    }
    try {
      projectOptimisticOperations(this.confirmedSnapshot.document, layer.operations, this.profile);
    } catch (error) {
      layer.blocked = message(error);
      this.publish();
      return undefined;
    }
    return { snapshot: this.confirmedSnapshot, operations: layer.operations };
  }
  sending(id: string): void {
    const layer = this.require(id);
    if (layer.phase === "sending") return;
    if (!this.prepare(id)) throw new Error(`Mutation "${id}" is not ready to send.`);
    layer.phase = "sending";
    layer.sentObservation = this.confirmedObservation;
    delete layer.error;
    this.publish();
  }
  /** A duplicate/late receipt settles no other layer, and cannot regress a newer confirmed base. */
  confirm(id: string, snapshot: ModelSnapshot): boolean {
    const index = this.layers.findIndex((layer) => layer.id === id);
    if (index < 0) return false;
    this.sameModel(snapshot);
    const layer = this.layers[index];
    const overtaken =
      this.confirmedObservation > (layer.sentObservation ?? layer.admittedObservation);
    this.layers.splice(index, 1);
    this.remember(id);
    if (
      !isOlderSnapshot(snapshot, this.confirmedSnapshot) &&
      !(overtaken && !hasComparableProjectionOrder(snapshot, this.confirmedSnapshot))
    ) {
      if (snapshotPublicationKey(snapshot) !== snapshotPublicationKey(this.confirmedSnapshot))
        this.confirmedObservation++;
      this.confirmedSnapshot = snapshot;
    }
    this.rebuild("own");
    return true;
  }
  reject(id: string, error: unknown): void {
    const layer = this.layers.find((layer) => layer.id === id);
    if (!layer || layer.phase === "failed") return;
    layer.phase = "failed";
    layer.error = message(error);
    delete layer.conflict;
    delete layer.blocked;
    this.rebuild("own");
  }
  /** Keep the visible intent and issue marker; an unknown result is never automatically retried. */
  uncertain(id: string, error: unknown): void {
    const layer = this.layers.find((layer) => layer.id === id);
    if (!layer || layer.phase === "failed") return;
    layer.phase = "uncertain";
    layer.error = message(error);
    delete layer.conflict;
    delete layer.blocked;
    this.rebuild("own");
  }
  /** Caller orders epochs/request-scoped receipts. Comparable older observations are also rejected here. */
  observe(snapshot: ModelSnapshot, profile?: Profile): void {
    this.sameModel(snapshot);
    // Navigation can hand a previously published working document back to the
    // coordinator. It must never become a new authoritative base.
    if (this.localDocuments.has(snapshot.document)) return;
    if (isOlderSnapshot(snapshot, this.confirmedSnapshot)) return;
    if (snapshotPublicationKey(snapshot) !== snapshotPublicationKey(this.confirmedSnapshot))
      this.confirmedObservation++;
    this.confirmedSnapshot = snapshot;
    if (profile) this.profile = profile;
    this.rebuild("foreign");
  }
  /** Only unsent intent can be cancelled. Sending/uncertain writes require a compensating edit. */
  cancel(id: string): boolean {
    const index = this.layers.findIndex((layer) => layer.id === id);
    if (index < 0) return false;
    const layer = this.layers[index];
    if (layer.phase !== "queued") return false;
    this.layers.splice(index, 1);
    this.remember(id);
    this.rebuild("own");
    return true;
  }
  dismiss(id: string): boolean {
    const index = this.layers.findIndex((layer) => layer.id === id && layer.phase === "failed");
    if (index < 0) return false;
    this.layers.splice(index, 1);
    this.remember(id);
    this.publish();
    return true;
  }
  /** Explicit user resolution of a foreign conflict. Does not retry uncertain or sent mutations. */
  rebase(id: string): boolean {
    const layer = this.layers.find((layer) => layer.id === id);
    if (layer?.phase !== "queued") return false;
    delete layer.conflict;
    delete layer.blocked;
    this.rebuild("own");
    return this.status(layer) === "queued";
  }
  private sameModel(snapshot: ModelSnapshot): void {
    if (snapshot.document.id !== this.confirmedSnapshot.document.id)
      throw new Error("An optimistic edit queue belongs to exactly one model.");
  }
  private require(id: string): Layer {
    const layer = this.layers.find((layer) => layer.id === id);
    if (!layer) throw new Error(`Mutation "${id}" is unavailable.`);
    return layer;
  }
  private remember(id: string): void {
    this.settled.add(id);
    while (this.settled.size > this.maxPending + this.maxIssues + 256)
      this.settled.delete(this.settled.values().next().value!);
  }
  private dependencies(layer: Layer, previous: readonly Layer[]): string[] {
    const dependencies = new Set(
      layer.forcedDependencies.filter((id) =>
        previous.some((other) => other.id === id && other.phase !== "failed"),
      ),
    );
    for (const other of previous) {
      if (other.phase === "failed") continue;
      if (
        other.writes.some(
          (write) =>
            layer.guards.some((guard) => optimisticPathsOverlap(write, guard.path)) ||
            layer.writes.some((path) => optimisticPathsOverlap(write, path)),
        )
      )
        dependencies.add(other.id);
    }
    return [...dependencies];
  }
  private dependencyIssue(layer: Layer): void {
    if (layer.phase !== "queued") return;
    const unresolved = layer.dependsOn
      .map((id) => this.layers.find((other) => other.id === id))
      .find(
        (other) =>
          other &&
          (this.status(other) === "uncertain" ||
            this.status(other) === "conflict" ||
            this.status(other) === "blocked"),
      );
    if (unresolved) layer.blocked = `Waiting for mutation "${unresolved.id}" to be resolved.`;
  }
  private rebuild(reason: "own" | "foreign"): void {
    let document = this.confirmedSnapshot.document;
    const prior: Layer[] = [];
    for (const layer of this.layers) {
      if (layer.phase === "failed") {
        prior.push(layer);
        continue;
      }
      delete layer.blocked;
      if (reason === "foreign" && layer.phase === "queued" && !layer.conflict) {
        const changed = layer.guards.filter(
          (guard) => !optimisticValuesEqual(optimisticValueAt(document, guard.path), guard.value),
        );
        // An own event can expose a normalized stable-ID creation before its HTTP
        // acknowledgement. Its later local edits must not become foreign conflicts.
        // Keep exact field guards for changes not explained by an unresolved own write.
        const ownWrites = prior
          .filter((previous) => previous.phase === "sending" || previous.phase === "uncertain")
          .flatMap((previous) => previous.intentWrites);
        const foreign = changed.some(
          (guard) => !optimisticGuardChangeExplained(document, guard, ownWrites),
        );
        if (foreign)
          layer.conflict =
            "This edit touches data changed elsewhere. Your draft is preserved for review.";
      }
      try {
        const projection: OptimisticProjection = projectOptimisticOperations(
          document,
          layer.operations,
          this.profile,
          { allowObservedEffects: layer.phase === "sending" || layer.phase === "uncertain" },
        );
        document = projection.document;
        layer.affected = mergeAffected(layer.affected, projection.affected);
        // Explicit foreign conflicts retain their original preconditions until the user rebases.
        if (!layer.conflict) layer.guards = projection.guards;
        layer.writes = projection.writes;
        layer.dependsOn = this.dependencies(layer, prior);
        this.dependencyIssue(layer);
      } catch (error) {
        layer.blocked = message(error);
        if (layer.phase === "queued" && reason === "own") delete layer.conflict;
      }
      prior.push(layer);
    }
    this.working =
      document === this.confirmedSnapshot.document
        ? this.confirmedSnapshot
        : { ...this.confirmedSnapshot, document };
    if (document !== this.confirmedSnapshot.document) this.localDocuments.add(document);
    const failed = this.layers.filter((layer) => layer.phase === "failed");
    for (const layer of failed.slice(0, Math.max(0, failed.length - this.maxIssues))) {
      this.layers.splice(this.layers.indexOf(layer), 1);
      this.remember(layer.id);
    }
    this.publish();
  }
  private status(layer: Layer): OptimisticStatus {
    if (layer.phase !== "queued") return layer.phase;
    if (layer.conflict) return "conflict";
    if (layer.blocked) return "blocked";
    return "queued";
  }
  private entry(layer: Layer): OptimisticEdit {
    const error = layer.conflict ?? layer.blocked ?? layer.error;
    return {
      id: layer.id,
      operations: layer.operations,
      status: this.status(layer),
      ...(error ? { error } : {}),
      dependsOn: layer.dependsOn,
      affected: layer.affected,
    };
  }
  private marks(): OptimisticMarks {
    const entities = new Map<string, OptimisticMark>(),
      relationships = new Map<string, OptimisticMark>(),
      views = new Map<string, OptimisticMark>();
    const occurrences = new Map<string, Map<string, OptimisticMark>>();
    const add = (map: Map<string, OptimisticMark>, id: string, entry: OptimisticEdit) => {
      const prior = map.get(id),
        status =
          prior && priority[prior.status] > priority[entry.status] ? prior.status : entry.status;
      map.set(id, {
        status,
        mutationIds: [...(prior?.mutationIds ?? []), entry.id],
        ...((status === entry.status ? entry.error : prior?.message)
          ? { message: status === entry.status ? entry.error : prior?.message }
          : {}),
      });
    };
    for (const layer of this.layers) {
      const entry = this.entry(layer);
      for (const id of layer.affected.entityIds) add(entities, id, entry);
      for (const id of layer.affected.relationshipIds) add(relationships, id, entry);
      for (const id of layer.affected.viewIds) add(views, id, entry);
      for (const { viewId, id } of layer.affected.occurrences) {
        const map = occurrences.get(viewId) ?? new Map<string, OptimisticMark>();
        add(map, id, entry);
        occurrences.set(viewId, map);
      }
    }
    return { entities, relationships, views, occurrences };
  }
  private publish(): void {
    this.generation++;
    this.publication = {
      snapshot: this.working,
      generation: this.generation,
      pending: this.layers.map((layer) => this.entry(layer)),
      marks: this.marks(),
    };
  }
}

function mergeAffected(left: OptimisticAffected, right: OptimisticAffected): OptimisticAffected {
  const occurrences = new Map<string, { viewId: string; id: string }>();
  for (const occurrence of [...left.occurrences, ...right.occurrences])
    occurrences.set(JSON.stringify([occurrence.viewId, occurrence.id]), occurrence);
  return {
    entityIds: [...new Set([...left.entityIds, ...right.entityIds])],
    relationshipIds: [...new Set([...left.relationshipIds, ...right.relationshipIds])],
    viewIds: [...new Set([...left.viewIds, ...right.viewIds])],
    occurrences: [...occurrences.values()],
  };
}

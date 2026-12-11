import {
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
  type Operation,
} from "@eclipse-glsp/protocol";
import type { Point } from "../contracts.js";
import { compareSnapshotVersions, hasComparableProjectionOrder } from "../snapshot-order.js";
import type { DisplayedVersion } from "./bend-gesture.js";
import { updateNamedPortGeometry } from "./named-ports.js";

interface Size {
  width: number;
  height: number;
}
/** The common mutable geometry of a GLSP model and a plain test fixture. */
export interface GeometryElement {
  id: string;
  type: string;
  position?: Point;
  size?: Size;
  routingPoints?: Point[];
  sourceId?: string;
  targetId?: string;
  children?: readonly GeometryElement[];
  args?: Record<string, unknown>;
}
interface Geometry {
  identity: string;
  position?: Point;
  size?: Size;
  routingPoints?: Point[];
  tabLeader?: string;
  crowded?: boolean;
  edgeArgs?: Record<string, unknown>;
}
interface Patch extends Geometry {
  id: string;
  gridSnap?: boolean;
}
interface Pending {
  id: string;
  operation: Operation;
  base: DisplayedVersion;
  patches: Patch[];
  state: "queued" | "sent" | "applied" | "rejected";
  settledAt?: number;
  applied?: DisplayedVersion;
  sentBase?: DisplayedVersion;
  sentAt?: number;
}

const identity = (element: GeometryElement): string =>
  JSON.stringify([
    element.type,
    element.args?.entityId ?? "",
    element.args?.relationshipId ?? "",
    element.args?.portId ?? "",
  ]);
const copyPoints = (points: readonly Point[]): Point[] => points.map(({ x, y }) => ({ x, y }));
const placementKeys = ["labelSegment", "labelRatio", "labelOffset"] as const;
const edgePresentationKeys = ["routing", "routeMode", ...placementKeys, "labelBasis"] as const;
function presentationPatch(args: Record<string, unknown> | undefined): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of edgePresentationKeys) if (args?.[key] !== undefined) result[key] = args[key];
  if (placementKeys.every((key) => typeof args?.[key] === "number")) {
    // A new legacy placement clears the previous basis, but a bend-only edit does not.
    result.labelBasis = args?.labelBasis ?? null;
  } else if (args?.clearLabelPlacement === true) {
    for (const key of placementKeys) result[key] = null;
    result.labelBasis = null;
  }
  return result;
}
function presentationArgs(
  values: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> {
  const args: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(values ?? {})) {
    if (value === null && placementKeys.includes(key as (typeof placementKeys)[number]))
      args.clearLabelPlacement = true;
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
      args[key] = value;
  }
  return args;
}
const versionOf = (root: GeometryElement): DisplayedVersion | undefined => {
  const { domainRevision, checksum, projectionGeneration, projectionEpoch } = root.args ?? {};
  return typeof domainRevision === "number" && typeof checksum === "string"
    ? {
        revision: domainRevision,
        checksum,
        ...(typeof projectionGeneration === "number" ? { projectionGeneration } : {}),
        ...(typeof projectionEpoch === "string" ? { projectionEpoch } : {}),
      }
    : undefined;
};
const sameDomainVersion = (a: DisplayedVersion, b: DisplayedVersion): boolean =>
  a.revision === b.revision && a.checksum === b.checksum;
const changedEpoch = (a: DisplayedVersion, b: DisplayedVersion): boolean =>
  a.projectionEpoch !== undefined &&
  b.projectionEpoch !== undefined &&
  a.projectionEpoch !== b.projectionEpoch;
// A file-leading receipt can lack DB publication metadata. Such versions need
// the model's wire observation boundary; numeric revision cannot order them.
const supersedesGeometry = (
  next: DisplayedVersion,
  previous: DisplayedVersion,
  observedLater: boolean,
): boolean =>
  hasComparableProjectionOrder(next, previous)
    ? compareSnapshotVersions(next, previous) > 0 && next.revision < previous.revision
    : observedLater && (changedEpoch(next, previous) || next.revision < previous.revision);
const coversGeometry = (
  next: DisplayedVersion,
  previous: DisplayedVersion,
  observedLater: boolean,
): boolean =>
  hasComparableProjectionOrder(next, previous)
    ? compareSnapshotVersions(next, previous) >= 0
    : sameDomainVersion(next, previous) || (observedLater && next.revision >= previous.revision);
const elementsOf = (root: GeometryElement): Map<string, GeometryElement> => {
  const elements = new Map<string, GeometryElement>();
  const visit = (element: GeometryElement) => {
    elements.set(element.id, element);
    element.children?.forEach(visit);
  };
  visit(root);
  return elements;
};
const readGeometry = (element: GeometryElement): Geometry => ({
  identity: identity(element),
  ...(element.position ? { position: { ...element.position } } : {}),
  ...(element.size ? { size: { ...element.size } } : {}),
  ...(element.routingPoints ? { routingPoints: copyPoints(element.routingPoints) } : {}),
  ...(element.routingPoints
    ? {
        edgeArgs: Object.fromEntries(
          edgePresentationKeys.map((key) => [key, element.args?.[key] ?? null]),
        ),
      }
    : {}),
  ...(element.args?.namedTab === true
    ? { tabLeader: String(element.args.tabLeader ?? "[]"), crowded: element.args.crowded === true }
    : {}),
});

/**
 * Presentation-only geometry, layered over the last authoritative graphical model.
 * The file-backed model's revision/checksum are never changed by a local preview.
 */
export class OptimisticGeometry {
  private pending: Pending[] = [];
  private authoritative = new Map<string, Geometry>();
  private authoritativeVersion?: DisplayedVersion;
  private readonly deliveries = new WeakMap<object, number>();
  private readonly acknowledged = new Map<
    string,
    { before: DisplayedVersion; after: DisplayedVersion; sentAt: number }
  >();
  private authoritativeDelivery = 0;
  private sequence = 0;
  private inFlight?: string;
  private closed = false;

  constructor(
    private modelId: string,
    private viewId: string,
    private changed: (count: number) => void = () => undefined,
    private invalidated: () => void = () => undefined,
  ) {}

  get count(): number {
    return this.closed ? 0 : this.pending.length;
  }

  /** Record wire order separately from the asynchronous GLSP command/render queue. */
  received(action: object): void {
    this.deliveries.set(action, ++this.sequence);
  }

  /** Called inside Set/UpdateModelCommand, before the new root can reach the viewer. */
  receiveModel(root: GeometryElement, action: object, changed?: ReadonlySet<string>): boolean {
    const version = versionOf(root);
    if (!version || root.args?.modelId !== this.modelId || root.args?.viewId !== this.viewId)
      return false;
    const deliveredAt = this.deliveries.get(action) ?? ++this.sequence;
    const order = this.authoritativeVersion
      ? compareSnapshotVersions(version, this.authoritativeVersion)
      : 1;
    if (order < 0 || (order === 0 && deliveredAt < this.authoritativeDelivery)) return false;
    const reset =
      (this.authoritativeVersion &&
        supersedesGeometry(
          version,
          this.authoritativeVersion,
          deliveredAt > this.authoritativeDelivery,
        )) ||
      this.pending.some(
        (entry) =>
          entry.applied &&
          supersedesGeometry(
            version,
            entry.applied,
            entry.sentAt !== undefined && deliveredAt > entry.sentAt,
          ),
      ) ||
      [...this.acknowledged.values()].some((entry) =>
        supersedesGeometry(version, entry.after, deliveredAt > entry.sentAt),
      );
    this.authoritativeVersion = version;
    this.authoritativeDelivery = deliveredAt;
    const previous = this.authoritative;
    this.authoritative = new Map(
      [...elementsOf(root)].map(([id, element]) => {
        const retained = previous.get(id);
        // A graph delta retains runtime elements, whose positions can already
        // contain local previews. Only replaced subtrees bring authoritative
        // geometry; an unrelated publication must not commit a pending overlay.
        return [
          id,
          changed && !changed.has(id) && retained?.identity === identity(element)
            ? retained
            : readGeometry(element),
        ];
      }),
    );
    if (reset) this.resetPending();
    const previousCount = this.pending.length;
    this.pending = this.pending.filter((entry) => {
      if (entry.settledAt === undefined) return true;
      if (entry.state === "rejected") return deliveredAt <= entry.settledAt;
      // A model may arrive before its matching acknowledgement. Publication
      // order also retires an overlay whose optimistic revision was rolled back.
      return (
        entry.state !== "applied" ||
        !entry.applied ||
        !coversGeometry(
          version,
          entry.applied,
          entry.sentAt !== undefined && deliveredAt > entry.sentAt,
        )
      );
    });
    this.render(root);
    if (this.pending.length !== previousCount) this.changed(this.count);
    return true;
  }

  /** Register a completed gesture. Sending is separate from immediate rendering. */
  enqueue(id: string, operation: Operation, root: GeometryElement): string {
    if (this.closed)
      throw new Error("The editor is disconnected. Reopen the model before editing.");
    if (this.pending.some((entry) => entry.state === "rejected"))
      throw new Error(
        "The previous layout edit was rejected. Wait for the current diagram before editing again.",
      );
    const base =
      typeof operation.args?.expectedRevision === "number" &&
      typeof operation.args.expectedChecksum === "string"
        ? this.versionForGuards(operation.args.expectedRevision, operation.args.expectedChecksum)
        : this.authoritativeVersion;
    if (!base) throw new Error("Wait for the diagram to finish loading before editing.");
    const elements = elementsOf(root);
    const patches: Patch[] = [];
    const collect = (item: Operation, depth = 0): void => {
      if (CompoundOperation.is(item)) {
        if (depth >= 3) throw new Error("This diagram edit is too large.");
        item.operationList.forEach((child) => collect(child, depth + 1));
      } else if (ChangeBoundsOperation.is(item)) {
        for (const bounds of item.newBounds) {
          const element = elements.get(bounds.elementId);
          if (!element?.position || !element.size)
            throw new Error("This node is no longer visible in the view.");
          const position = bounds.newPosition ?? element.position;
          const snap = item.args?.gridSnap === true;
          patches.push({
            id: element.id,
            identity: identity(element),
            gridSnap: snap,
            position: {
              x: snap ? position.x : Math.round(position.x),
              y: snap ? position.y : Math.round(position.y),
            },
            size: { ...(bounds.newSize ?? element.size) },
          });
        }
      } else if (ChangeRoutingPointsOperation.is(item)) {
        for (const route of item.newRoutingPoints) {
          const element = elements.get(route.elementId);
          if (!element?.routingPoints)
            throw new Error("This relationship is no longer visible in the view.");
          patches.push({
            id: element.id,
            identity: identity(element),
            routingPoints: copyPoints(route.newRoutingPoints ?? []),
            edgeArgs: presentationPatch(item.args),
          });
        }
      } else throw new Error("This operation does not change diagram geometry.");
    };
    collect(operation);
    if (!patches.length) throw new Error("This diagram edit contains no geometry changes.");
    const tail = this.pending.at(-1);
    const field = (patch: Patch) =>
      `${patch.id}\0${patch.identity}\0${patch.routingPoints ? "route" : "bounds"}`;
    const latest = new Map(patches.map((patch) => [field(patch), patch]));
    const previous = tail ? new Map(tail.patches.map((patch) => [field(patch), patch])) : undefined;
    const identities = new Map(patches.map((patch) => [patch.id, patch.identity]));
    const sharedIdentitiesAgree = tail?.patches.every(
      (old) => !identities.has(old.id) || identities.get(old.id) === old.identity,
    );
    const merged = new Map(previous);
    for (const [key, patch] of latest)
      merged.set(key, {
        ...merged.get(key),
        ...patch,
        ...(patch.edgeArgs
          ? { edgeArgs: { ...merged.get(key)?.edgeArgs, ...patch.edgeArgs } }
          : {}),
      });
    const mergedPatches = [...merged.values()];
    const nodeCount = mergedPatches.filter((patch) => patch.position).length;
    const edgeCount = mergedPatches.filter((patch) => patch.routingPoints).length;
    const routeGroupCount = new Set(
      mergedPatches
        .filter((patch) => patch.routingPoints)
        .map((patch) => JSON.stringify(presentationArgs(patch.edgeArgs))),
    ).size;
    if (
      tail?.state === "queued" &&
      sameDomainVersion(tail.base, base) &&
      tail.base.projectionGeneration === base.projectionGeneration &&
      tail.base.projectionEpoch === base.projectionEpoch &&
      sharedIdentitiesAgree &&
      nodeCount <= 2000 &&
      edgeCount <= 4000 &&
      routeGroupCount <= 48
    ) {
      tail.patches = mergedPatches;
      const operations: Operation[] = [];
      for (const gridSnap of [false, true]) {
        const newBounds = tail.patches
          .filter((patch) => patch.position && patch.size && Boolean(patch.gridSnap) === gridSnap)
          .map((patch) => ({
            elementId: patch.id,
            newPosition: { ...patch.position! },
            newSize: { ...patch.size! },
          }));
        if (newBounds.length)
          operations.push({ ...ChangeBoundsOperation.create(newBounds), args: { gridSnap } });
      }
      // Routing metadata belongs to each edge. Group only equivalent metadata;
      // otherwise coalescing a label drag could move another edge's caption.
      const routeGroups = new Map<
        string,
        {
          args: ReturnType<typeof presentationArgs>;
          routes: { elementId: string; newRoutingPoints: Point[] }[];
        }
      >();
      for (const patch of tail.patches.filter((patch) => patch.routingPoints)) {
        const args = presentationArgs(patch.edgeArgs),
          key = JSON.stringify(args);
        const group = routeGroups.get(key) ?? { args, routes: [] };
        group.routes.push({
          elementId: patch.id,
          newRoutingPoints: copyPoints(patch.routingPoints!),
        });
        routeGroups.set(key, group);
      }
      for (const { args, routes } of routeGroups.values())
        operations.push({ ...ChangeRoutingPointsOperation.create(routes), args });
      tail.operation =
        operations.length === 1
          ? { ...operations[0], args: { ...operation.args, ...operations[0].args } }
          : CompoundOperation.create(operations, { args: { ...operation.args } });
      return tail.id;
    }
    this.pending.push({
      id,
      operation: structuredClone(operation),
      base: { ...base },
      patches,
      state: "queued",
    });
    this.changed(this.count);
    return id;
  }

  /** One write at a time; only successful writes from this canvas may advance guards. */
  next(): { id: string; operation: Operation } | undefined {
    if (this.closed || this.inFlight || this.pending.some((entry) => entry.state === "rejected"))
      return;
    const entry = this.pending.find((item) => item.state === "queued");
    if (!entry) return;
    const rebased = this.rebaseVersion(entry.base),
      observed = this.versionForGuards(rebased.revision, rebased.checksum);
    // Republishing identical domain state does not change write guards. Record
    // its latest known publication when the operation actually leaves the queue.
    const base =
      !changedEpoch(observed, rebased) && compareSnapshotVersions(observed, rebased) > 0
        ? observed
        : rebased;
    entry.sentBase = { ...base };
    // A pre-send model may execute after its acknowledgement in GLSP's queue.
    // It must not be confused with a fresh authoritative repair of that write.
    entry.sentAt = ++this.sequence;
    entry.state = "sent";
    this.inFlight = entry.id;
    return {
      id: entry.id,
      operation: {
        ...entry.operation,
        args: {
          ...entry.operation.args,
          expectedRevision: base.revision,
          expectedChecksum: base.checksum,
          clientMutationId: entry.id,
        },
      },
    };
  }

  /** Recover observation metadata without changing the actual revision/checksum guards. */
  versionForGuards(revision: number, checksum: string): DisplayedVersion {
    const version = { revision, checksum };
    if (this.authoritativeVersion && sameDomainVersion(version, this.authoritativeVersion))
      return { ...this.authoritativeVersion };
    for (const entry of [...this.acknowledged.values()].reverse()) {
      if (sameDomainVersion(version, entry.after)) return { ...entry.after };
      if (sameDomainVersion(version, entry.before)) return { ...entry.before };
    }
    return version;
  }

  /** Advance only through this canvas's verified writes, never foreign observations. */
  rebaseVersion(version: DisplayedVersion): DisplayedVersion {
    let base =
      version.projectionGeneration === undefined && version.projectionEpoch === undefined
        ? this.versionForGuards(version.revision, version.checksum)
        : version;
    const visited = new Set<string>();
    while (!visited.has(base.checksum)) {
      visited.add(base.checksum);
      const own = this.acknowledged.get(base.checksum);
      if (
        !own ||
        !sameDomainVersion(own.before, base) ||
        changedEpoch(base, own.before) ||
        compareSnapshotVersions(base, own.before) > 0
      )
        break;
      base = own.after;
    }
    return { ...base };
  }

  applied(id: string, beforeChecksum: string, after: DisplayedVersion): boolean {
    const entry = this.pending.find((item) => item.id === id && item.state === "sent");
    if (!entry) return false;
    const observedLater = entry.sentAt !== undefined && this.authoritativeDelivery > entry.sentAt;
    if (
      this.authoritativeVersion &&
      supersedesGeometry(this.authoritativeVersion, after, observedLater)
    ) {
      // The receipt can arrive after the authoritative repair. Do not replay
      // dependent gestures or resurrect an acknowledgement from that old state.
      this.resetPending();
      return true;
    }
    entry.state = "applied";
    entry.applied = { ...after };
    entry.settledAt = ++this.sequence;
    if (this.inFlight === id) this.inFlight = undefined;
    // Server checks both domain guards. Retain the exact sent publication as
    // well: generation is independent of domain revision and cannot be inferred.
    const before = entry.sentBase ?? entry.base;
    if (before.checksum === beforeChecksum && after.revision === before.revision + 1) {
      this.acknowledged.set(beforeChecksum, {
        before: { ...before },
        after: { ...after },
        sentAt: entry.sentAt ?? this.sequence,
      });
    }
    // Retain a bounded acknowledgement chain for a gesture started before the
    // previous local model update rendered. No foreign transition enters it.
    while (this.acknowledged.size > 128)
      this.acknowledged.delete(this.acknowledged.keys().next().value!);
    if (
      this.authoritativeVersion &&
      coversGeometry(this.authoritativeVersion, after, observedLater)
    ) {
      this.pending = this.pending.filter((item) => item !== entry);
      this.changed(this.count);
    }
    return true;
  }

  private resetPending(): void {
    this.pending = [];
    this.inFlight = undefined;
    this.acknowledged.clear();
    this.invalidated();
    // Pair the reset notification with settlement even when no local write was
    // pending, so callers cannot carry rejection state into the next gesture.
    this.changed(this.count);
  }

  rejected(id: string): boolean {
    const index = this.pending.findIndex((item) => item.id === id && item.state === "sent");
    if (index < 0) return false;
    const settledAt = ++this.sequence;
    // Later gestures may have started from the rejected geometry. Do not turn
    // their absolute positions into a second attempt at the rejected edit.
    for (const entry of this.pending.slice(index)) {
      if (entry.state === "applied") continue;
      entry.state = "rejected";
      entry.settledAt = settledAt;
    }
    if (this.inFlight === id) this.inFlight = undefined;
    return true;
  }

  /** Dispatch failed before a server acknowledgement; restore the known model. */
  failed(id: string): void {
    const index = this.pending.findIndex((entry) => entry.id === id);
    if (index < 0) return;
    this.pending.splice(index);
    if (!this.pending.some((entry) => entry.id === this.inFlight)) this.inFlight = undefined;
    this.changed(this.count);
  }

  disconnect(): void {
    this.closed = true;
    // A received success already verifies persistence, even if its model packet
    // has not rendered yet. Keep that geometry and discard unconfirmed edits.
    this.pending = this.pending.filter((entry) => entry.state === "applied");
    this.inFlight = undefined;
    this.changed(0);
  }

  /** Synchronous: safe inside a GLSP command immediately before viewer.update. */
  render(root: GeometryElement): void {
    const elements = elementsOf(root);
    const write = (element: GeometryElement, geometry: Geometry): void => {
      if (identity(element) !== geometry.identity) return;
      if (geometry.position) element.position = { ...geometry.position };
      if (geometry.size) element.size = { ...geometry.size };
      if (geometry.routingPoints) element.routingPoints = copyPoints(geometry.routingPoints);
      if (geometry.edgeArgs) {
        element.args ??= {};
        for (const [key, value] of Object.entries(geometry.edgeArgs)) {
          if (value === null) delete element.args[key];
          else element.args[key] = value;
        }
      }
      if (element.args && geometry.tabLeader !== undefined) {
        element.args.tabLeader = geometry.tabLeader;
        element.args.crowded = geometry.crowded;
      }
    };
    for (const [id, geometry] of this.authoritative) {
      const element = elements.get(id);
      if (element) write(element, geometry);
    }
    for (const entry of this.pending) {
      for (const patch of entry.patches) {
        const element = elements.get(patch.id);
        if (!element || identity(element) !== patch.identity) continue;
        write(element, patch);
        if (!patch.size) continue;
        const original = this.authoritative.get(element.id);
        if (!original?.size) continue;
        for (const port of element.children ?? []) {
          if (port.args?.namedTab === true) continue;
          const saved = this.authoritative.get(port.id);
          if (
            !saved?.position ||
            !saved.size ||
            !port.position ||
            identity(port) !== saved.identity
          )
            continue;
          const half = { x: saved.size.width / 2, y: saved.size.height / 2 };
          const x = original.size.width ? (saved.position.x + half.x) / original.size.width : 0.5;
          const y = original.size.height ? (saved.position.y + half.y) / original.size.height : 0.5;
          switch (port.args?.side) {
            case "left":
              port.position = { x: -half.x, y: patch.size.height * y - half.y };
              break;
            case "right":
              port.position = { x: patch.size.width - half.x, y: patch.size.height * y - half.y };
              break;
            case "top":
              port.position = { x: patch.size.width * x - half.x, y: -half.y };
              break;
            case "bottom":
              port.position = { x: patch.size.width * x - half.x, y: patch.size.height - half.y };
              break;
          }
        }
      }
    }
    updateNamedPortGeometry(root);
  }
}

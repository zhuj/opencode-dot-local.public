import { bpmnAppearance, bpmnCaptionLines } from "./bpmn-appearance.js";
import { resolveConnectionPreferences } from "./connection-preferences.js";
import type {
  Bounds,
  DiagramView,
  ModelDocument,
  NodeOccurrence,
  Operation,
  Point,
  Profile,
  ViewLayoutSettings,
} from "./contracts.js";
import type { FiniteLayoutOptions, FiniteLayoutRuntime } from "./finite-layout.js";
import type { LayoutPlan } from "./layout.js";
import { nodeEnvelopeDistance } from "./layout-distances.js";
import {
  groupEncloses,
  type LayoutGroupRegion,
  type LayoutGroups,
  resolveLayoutGroups,
} from "./layout-groups.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { nodePortBounds, nodePortLayoutBounds } from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { ALL_VIEW_ID, entityCaption, projectView, viewTypeFor } from "./projections.js";
import {
  inflate,
  SchematicSpatialIndex,
  schematicRound,
  segmentBounds,
} from "./schematic-geometry.js";
import { nodeTypeForView } from "./view-representation.js";

export type GroupPlacementPlanner = (
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime?: FiniteLayoutRuntime,
) => Promise<LayoutPlan> | LayoutPlan;

export interface GroupedPlacementPlan extends LayoutPlan {
  groupPlacement: {
    groups: number;
    arrangedRegions: number;
    retainedRegions: number;
    retainedNodeIds: string[];
  };
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const boundsOf = ({ x, y, width, height }: Bounds): Bounds => ({ x, y, width, height });
const sameBounds = (a: Bounds, b: Bounds) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
const manual = (edge: { routeMode?: string; routingPoints?: readonly Point[] }) =>
  edge.routeMode === "manual" || (edge.routeMode !== "auto" && !!edge.routingPoints?.length);
const regionName = (region: LayoutGroupRegion) =>
  region.groupIds.length
    ? `Group ${region.groupIds.slice(0, 6).join(" / ")}${region.groupIds.length > 6 ? " and other shared owners" : ""}`
    : "Ungrouped nodes";
const coordinateLimit = 1_000_000;
class GroupPlacementLimit extends Error {
  constructor() {
    super("The group placement budget ended.");
  }
}

/** These views generate rows or lanes rather than displaying saved freeform bounds. */
export function nonFreeformGroupLayoutRenderer(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): "table" | "matrix" | "kanban" | "swimlanes" | undefined {
  const view = projectView(document, profile, viewId),
    renderer = viewTypeFor(profile, view.viewTypeId)?.renderer;
  return renderer === "table" ||
    renderer === "matrix" ||
    renderer === "kanban" ||
    renderer === "swimlanes"
    ? renderer
    : undefined;
}

function protectedNodes(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  groups: LayoutGroups,
): Set<string> {
  const view = projectView(document, profile, viewId),
    selected = options.nodeIds && new Set(options.nodeIds);
  const fixed = new Set([...groups.fixedGroupIds, ...groups.blockedNodeIds]);
  for (const node of Object.values(view.nodes))
    if (
      (selected && !selected.has(node.id)) ||
      (options.respectPins === true && view.nodeHints?.[node.id]?.pinned)
    )
      fixed.add(node.id);
  if (options.preserveManualRoutes === true && !("resetRoutes" in options && options.resetRoutes))
    for (const edge of Object.values(view.edges))
      if (manual(edge)) {
        fixed.add(edge.sourceOccurrenceId);
        fixed.add(edge.targetOccurrenceId);
      }
  return fixed;
}

/** Change only a private geometry snapshot, retaining full-view port context. */
function positioned(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  positions: ReadonlyMap<string, Bounds>,
): ModelDocument {
  const view = projectView(document, profile, viewId);
  const nodes = Object.fromEntries(
    Object.values(view.nodes).map((node) => [node.id, { ...node, ...positions.get(node.id) }]),
  );
  if (viewId === ALL_VIEW_ID)
    return {
      ...document,
      allLayout: {
        ...document.allLayout,
        edges: document.allLayout?.edges ?? {},
        nodes: Object.fromEntries(Object.values(nodes).map((node) => [node.id, boundsOf(node)])),
      },
    };
  return {
    ...document,
    views: {
      ...document.views,
      [viewId]: { ...document.views[viewId], nodes: { ...document.views[viewId].nodes, ...nodes } },
    },
  };
}

/** Displayed tabs and outside BPMN captions must fit as well as the node body. */
function envelopesFor(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  stable = true,
): Map<string, Bounds> {
  const view = projectView(document, profile, viewId),
    ports = portsForView(document, profile, view, options.display);
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  return new Map(
    Object.values(view.nodes).map((node) => {
      let envelope = stable
        ? nodePortLayoutBounds(node, ports.get(node.id))
        : nodePortBounds(node, ports.get(node.id));
      const entity = document.entities[node.entityId],
        originalType = entity && types.get(entity.type);
      const type = originalType && nodeTypeForView(originalType, options.display, entity);
      const caption =
        type &&
        bpmnAppearance(
          type.systemId ? type : { ...type, systemId: profile.id },
          node.width,
          node.height,
          entity?.properties,
        )?.caption;
      if (caption?.placement === "outside" && entity) {
        const lines = bpmnCaptionLines(entityCaption(entity, type, document), caption);
        if (lines.length) {
          const left =
            node.x + caption.x - (caption.anchor === "middle" ? caption.width / 2 : 0) - 3;
          const top = node.y + lines[0].y - caption.fontSize - 3;
          const right = left + caption.width + 6,
            bottom = node.y + lines.at(-1)!.y + 5;
          const x = Math.min(envelope.x, left),
            y = Math.min(envelope.y, top);
          envelope = {
            x,
            y,
            width: Math.max(envelope.x + envelope.width, right) - x,
            height: Math.max(envelope.y + envelope.height, bottom) - y,
          };
        }
      }
      return [node.id, envelope];
    }),
  );
}

function geometryProblem(
  original: ModelDocument,
  final: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  groups: LayoutGroups,
): string | undefined {
  const before = projectView(original, profile, viewId),
    after = projectView(final, profile, viewId);
  // Fitting reserves both automatic tab sides. The final audit must also detect
  // a displayed tab changing sides while its body and stable envelope stay put.
  const oldEnvelopes = envelopesFor(original, profile, viewId, options, false),
    newEnvelopes = envelopesFor(final, profile, viewId, options, false);
  const changed = new Set<string>(),
    fixed = protectedNodes(original, profile, viewId, options, groups);
  for (const [id, node] of Object.entries(before.nodes)) {
    const next = after.nodes[id];
    if (
      !next ||
      next.entityId !== node.entityId ||
      next.width !== node.width ||
      next.height !== node.height
    )
      return `Group preservation requires the same node appearances and sizes (${id}).`;
    if (fixed.has(id) && !sameBounds(node, next))
      return `Protected node or group boundary ${id} would move.`;
    if (!sameBounds(node, next) || !sameBounds(oldEnvelopes.get(id)!, newEnvelopes.get(id)!))
      changed.add(id);
  }
  if (Object.keys(after.nodes).length !== Object.keys(before.nodes).length)
    return "Group preservation cannot change view membership.";
  if (!changed.size) return;
  if (!groups.complete)
    return "Original group constraints could not be resolved within the bounded work limit.";
  const distance = resolveConnectionPreferences(before.layout, options).minimumNodeDistance;
  const index = new SchematicSpatialIndex<Bounds & { id: string }>();
  let work = 0;
  for (const [id, envelope] of newEnvelopes) {
    const ancestors = groups.memberGroupIds.get(id) ?? [];
    if (changed.has(id)) {
      if (
        ![envelope.x, envelope.y, envelope.x + envelope.width, envelope.y + envelope.height].every(
          (value) => Number.isFinite(value) && Math.abs(value) <= coordinateLimit,
        )
      )
        return `Node ${id} would exceed the canvas bounds.`;
      for (const owner of ancestors)
        if (!groupEncloses(groups.groups.get(owner)!.contentBounds, envelope))
          return `Node ${id}, its displayed ports, or its caption would leave the content area of group ${owner}.`;
    }
    for (const other of index.query(inflate(envelope, distance))) {
      if (++work > 4_000_000) return "Group geometry verification reached its bounded work limit.";
      if (!changed.has(id) && !changed.has(other.id)) continue;
      if (ancestors.includes(other.id) || groups.memberGroupIds.get(other.id)?.includes(id))
        continue;
      if (nodeEnvelopeDistance(envelope, other) < distance - 0.002)
        return `Node ${id} would intersect or crowd fixed group, sibling, or unrelated node ${other.id}.`;
    }
    index.add({ ...envelope, id });
  }
}

/** Recheck frozen original constraints after the full router reassigns ports.
 * Existing conflicts on completely unchanged geometry remain diagnostics; they
 * do not authorize a new spill or movement of a protected frame. */
export function groupedPlacementProblem(
  original: ModelDocument,
  final: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
): string | undefined {
  return geometryProblem(
    original,
    final,
    profile,
    viewId,
    options,
    resolveLayoutGroups(original, profile, viewId, options.display),
  );
}

function privateView(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  region: LayoutGroupRegion,
  fixed: ReadonlySet<string>,
): { document: ModelDocument; viewId: string } {
  const view = projectView(document, profile, viewId),
    present = new Set(region.nodeIds);
  let temporaryId = viewId;
  if (viewId === ALL_VIEW_ID) {
    temporaryId = "group-layout-preview";
    while (document.views[temporaryId]) temporaryId += "-";
  }
  const local: DiagramView = {
    id: temporaryId,
    name: view.name,
    viewTypeId: view.viewTypeId,
    nodes: Object.fromEntries(region.nodeIds.map((id) => [id, { ...view.nodes[id] }])),
    edges: Object.fromEntries(
      Object.values(view.edges)
        .filter(
          (edge) => present.has(edge.sourceOccurrenceId) && present.has(edge.targetOccurrenceId),
        )
        .map((edge) => [edge.id, { ...edge }]),
    ),
    layout: view.layout && { ...view.layout },
    nodeHints: Object.fromEntries(
      region.nodeIds.flatMap((id) =>
        fixed.has(id)
          ? [[id, { ...view.nodeHints?.[id], pinned: true }]]
          : view.nodeHints?.[id]
            ? [[id, { ...view.nodeHints[id] }]]
            : [],
      ),
    ),
  };
  return {
    document: { ...document, views: { ...document.views, [temporaryId]: local } },
    viewId: temporaryId,
  };
}

function readPlacement(
  plan: LayoutPlan,
  viewId: string,
  region: LayoutGroupRegion,
  original: Readonly<Record<string, NodeOccurrence>>,
  fixed: ReadonlySet<string>,
): { nodes: Map<string, Bounds>; settings?: ViewLayoutSettings | null } {
  const allowed = new Set(region.nodeIds),
    nodes = new Map<string, Bounds>();
  let settings: ViewLayoutSettings | null | undefined;
  const add = (id: string, bounds: Bounds) => {
    if (
      !allowed.has(id) ||
      !original[id] ||
      bounds.width !== original[id].width ||
      bounds.height !== original[id].height
    )
      throw new Error("A group placement must preserve its scoped node appearances and sizes.");
    if (fixed.has(id) && !sameBounds(bounds, original[id]))
      throw new Error(`A group placement attempted to move protected node ${id}.`);
    nodes.set(id, boundsOf(bounds));
  };
  for (const operation of plan.operations) {
    if (!("viewId" in operation) || operation.viewId !== viewId)
      throw new Error("Group placement must affect only its temporary view.");
    if (operation.kind === "updateNodeOccurrence") add(operation.occurrenceId, operation.bounds);
    else if (operation.kind === "updateViewLayout") {
      for (const [id, bounds] of Object.entries(operation.nodes ?? {})) add(id, bounds);
      if (operation.settings !== undefined) settings = operation.settings;
      if (operation.nodeHints && Object.keys(operation.nodeHints).length)
        throw new Error("Group placement cannot alter saved hints or membership.");
    } else if (operation.kind !== "updateEdgeOccurrence")
      throw new Error("Group placement cannot change semantic objects or memberships.");
  }
  return { nodes, settings };
}

/** Bound search to whole-arrangement translations: the selected algorithm's
 * relative placement and every node size survive fitting unchanged. */
function fitRegion(
  region: LayoutGroupRegion,
  movable: readonly string[],
  candidates: ReadonlyMap<string, Bounds>,
  envelopes: ReadonlyMap<string, Bounds>,
  obstacles: readonly (Bounds & { id: string })[],
  gap: number,
  check: () => void,
): Map<string, Bounds> | undefined {
  const moving = movable.map((id) => ({ ...envelopes.get(id)!, id }));
  if (!moving.length) return new Map();
  const internal = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const item of moving) {
    check();
    if (
      internal
        .query(inflate(item, gap))
        .some((other) => nodeEnvelopeDistance(item, other) < gap - 0.002)
    )
      return;
    internal.add(item);
  }
  const left = Math.min(...moving.map((item) => item.x)),
    top = Math.min(...moving.map((item) => item.y));
  const right = Math.max(...moving.map((item) => item.x + item.width)),
    bottom = Math.max(...moving.map((item) => item.y + item.height));
  const area = region.bounds ?? {
    x: -coordinateLimit,
    y: -coordinateLimit,
    width: coordinateLimit * 2,
    height: coordinateLimit * 2,
  };
  const minX = area.x - left,
    maxX = area.x + area.width - right;
  const minY = area.y - top,
    maxY = area.y + area.height - bottom;
  if (maxX < minX - 0.002 || maxY < minY - 0.002) return;
  const index = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const obstacle of obstacles) index.add(obstacle);
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
  const queued = new Set<string>(),
    shifts: Point[] = [];
  const enqueue = (x: number, y: number) => {
    if (shifts.length >= 256 || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const shift = {
      x: schematicRound(clamp(x, minX, maxX)),
      y: schematicRound(clamp(y, minY, maxY)),
    };
    const key = `${shift.x}:${shift.y}`;
    if (!queued.has(key)) {
      queued.add(key);
      shifts.push(shift);
    }
  };
  enqueue(0, 0);
  enqueue((minX + maxX) / 2, (minY + maxY) / 2);
  if (region.bounds) for (const x of [minX, maxX]) for (const y of [minY, maxY]) enqueue(x, y);
  for (let attempt = 0; attempt < shifts.length && attempt < 128; attempt++) {
    check();
    const shift = shifts[attempt];
    let clear = true;
    for (const item of moving) {
      const translated = { ...item, x: item.x + shift.x, y: item.y + shift.y };
      if (!groupEncloses(area, translated)) {
        clear = false;
        break;
      }
      for (const obstacle of index.query(inflate(translated, gap))) {
        check();
        if (nodeEnvelopeDistance(translated, obstacle) >= gap - 0.002) continue;
        clear = false;
        enqueue(obstacle.x - gap - item.x - item.width, shift.y);
        enqueue(obstacle.x + obstacle.width + gap - item.x, shift.y);
        enqueue(shift.x, obstacle.y - gap - item.y - item.height);
        enqueue(shift.x, obstacle.y + obstacle.height + gap - item.y);
      }
    }
    if (clear)
      return new Map(
        movable.map((id) => {
          const bounds = candidates.get(id)!;
          return [
            id,
            {
              ...bounds,
              x: schematicRound(bounds.x + shift.x),
              y: schematicRound(bounds.y + shift.y),
            },
          ];
        }),
      );
  }
}

/** The callback is the actual chosen algorithm in placement-only mode. No local
 * routes or intermediate checkpoints can escape this constrained composition. */
export async function planGroupedPlacement(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: FiniteLayoutOptions,
  planPlacement: GroupPlacementPlanner,
  onProgress?: LayoutProgressReporter,
  runtime: FiniteLayoutRuntime = {},
): Promise<GroupedPlacementPlan> {
  runtime.signal?.throwIfAborted();
  const renderer = nonFreeformGroupLayoutRenderer(document, profile, viewId);
  if (renderer)
    return {
      operations: [],
      nodeCount: 0,
      edgeCount: 0,
      warnings: [
        `Group preservation does not rearrange the ${renderer} view because its rows or lanes are generated from source data. Saved geometry and settings were kept.`,
      ],
      groupPlacement: { groups: 0, arrangedRegions: 0, retainedRegions: 0, retainedNodeIds: [] },
    };
  const now = runtime.now ?? (() => performance.now()),
    started = now();
  const duration = Math.max(0, Math.min(30_000, runtime.budgetMs ?? 5_000));
  if (!Number.isFinite(duration)) throw new RangeError("Group placement budget must be finite.");
  const deadline = started + duration,
    controller = new AbortController();
  const signal = runtime.signal
    ? AbortSignal.any([runtime.signal, controller.signal])
    : controller.signal;
  const timer = setTimeout(() => controller.abort(new GroupPlacementLimit()), duration);
  let workUnits = 0;
  const check = () => {
    runtime.signal?.throwIfAborted();
    if (now() >= deadline || controller.signal.aborted || ++workUnits > 4_000_000)
      throw new GroupPlacementLimit();
  };
  const warnings = new Set<string>(),
    positions = new Map<string, Bounds>(),
    retained = new Set<string>();
  let arrangedRegions = 0,
    retainedRegions = 0,
    settings: ViewLayoutSettings | null | undefined;
  try {
    let groups: LayoutGroups;
    try {
      groups = resolveLayoutGroups(document, profile, viewId, options.display, { check });
    } catch (error) {
      runtime.signal?.throwIfAborted();
      if (!(error instanceof GroupPlacementLimit)) throw error;
      onProgress?.({ stage: "finalizing" });
      return {
        operations: [],
        nodeCount: 0,
        edgeCount: 0,
        warnings: [
          `${error.message} Original group constraints were not fully resolved; member positions and saved settings were kept.`,
        ],
        groupPlacement: {
          groups: 0,
          arrangedRegions: 0,
          retainedRegions: 0,
          retainedNodeIds: Object.keys(projectView(document, profile, viewId).nodes).sort(compare),
        },
      };
    }
    for (const warning of groups.warnings) warnings.add(warning);
    const view = projectView(document, profile, viewId),
      fixed = protectedNodes(document, profile, viewId, options, groups);
    const preferences = resolveConnectionPreferences(view.layout, options);
    const keep = (region: LayoutGroupRegion, reason: string) => {
      retainedRegions++;
      region.nodeIds.forEach((id) => retained.add(id));
      warnings.add(
        `${regionName(region)}: ${reason} Existing member positions were kept; no node was moved outside its group.`,
      );
    };
    for (const region of groups.regions) {
      const movable = region.nodeIds.filter((id) => !fixed.has(id));
      if (!movable.length) continue;
      if (!groups.complete) {
        keep(region, "The original constraints were not completely resolved.");
        continue;
      }
      try {
        check();
        const current = positioned(document, profile, viewId, positions),
          currentView = projectView(current, profile, viewId);
        const beforeEnvelopes = envelopesFor(current, profile, viewId, options);
        const fixedInside = region.nodeIds.filter((id) => fixed.has(id));
        if (
          region.bounds &&
          fixedInside.some((id) => !groupEncloses(region.bounds!, beforeEnvelopes.get(id)!))
        ) {
          keep(
            region,
            "A protected member already extends into a header or outside the available content area.",
          );
          continue;
        }
        if (region.nodeIds.length < 2) {
          if (
            region.bounds &&
            movable.some((id) => !groupEncloses(region.bounds!, beforeEnvelopes.get(id)!))
          )
            keep(
              region,
              "The existing member or its displayed ports do not fit inside the available content area.",
            );
          continue;
        }
        const local = privateView(current, profile, viewId, region, fixed);
        const rootIds =
          "rootIds" in options && options.rootIds?.filter((id) => region.nodeIds.includes(id));
        const localOptions = {
          ...options,
          preserveGroups: false,
          respectPins: true,
          nodeIds: movable,
          ...(rootIds ? { rootIds } : {}),
        } as FiniteLayoutOptions;
        const plan = await planPlacement(
          local.document,
          profile,
          local.viewId,
          localOptions,
          onProgress,
          { ...runtime, checkpoint: undefined, signal, budgetMs: Math.max(0, deadline - now()) },
        );
        check();
        const proposal = readPlacement(plan, local.viewId, region, currentView.nodes, fixed);
        for (const warning of plan.warnings) warnings.add(`${regionName(region)}: ${warning}`);
        const candidates = new Map(
          movable.map((id) => [id, proposal.nodes.get(id) ?? boundsOf(currentView.nodes[id])]),
        );
        const proposed = positioned(
          current,
          profile,
          viewId,
          new Map([...positions, ...candidates]),
        );
        const candidateEnvelopes = envelopesFor(proposed, profile, viewId, options);
        const moving = new Set(movable),
          allowedFrames = new Set(region.groupIds);
        const obstacles: (Bounds & { id: string })[] = [...beforeEnvelopes].flatMap(
          ([id, bounds]) => (!moving.has(id) && !allowedFrames.has(id) ? [{ ...bounds, id }] : []),
        );
        if (options.preserveManualRoutes === true)
          for (const edge of Object.values(view.edges))
            if (manual(edge)) {
              const source = currentView.nodes[edge.sourceOccurrenceId],
                target = currentView.nodes[edge.targetOccurrenceId];
              const center = (node: Bounds) => ({
                x: node.x + node.width / 2,
                y: node.y + node.height / 2,
              });
              const points = [center(source), ...(edge.routingPoints ?? []), center(target)];
              for (let index = 1; index < points.length; index++)
                obstacles.push({
                  ...segmentBounds(
                    points[index - 1],
                    points[index],
                    preferences.minimumNodeEdgeDistance,
                  ),
                  id: `protected-route:${edge.id}`,
                });
            }
        const fitted = fitRegion(
          region,
          movable,
          candidates,
          candidateEnvelopes,
          obstacles,
          preferences.minimumNodeDistance,
          check,
        );
        if (!fitted) {
          keep(
            region,
            "The selected arrangement cannot fit around fixed geometry at the requested spacing.",
          );
          continue;
        }
        const combined = new Map([...positions, ...fitted]);
        const final = positioned(document, profile, viewId, combined);
        const problem = geometryProblem(document, final, profile, viewId, options, groups);
        if (problem) {
          keep(region, problem);
          continue;
        }
        if (proposal.settings !== undefined) settings = proposal.settings;
        let changed = false;
        for (const [id, bounds] of fitted)
          if (!sameBounds(bounds, view.nodes[id])) {
            positions.set(id, bounds);
            changed = true;
          }
        if (changed) arrangedRegions++;
      } catch (error) {
        runtime.signal?.throwIfAborted();
        keep(region, error instanceof Error ? error.message : String(error));
      }
    }
    const nodes = Object.fromEntries([...positions].sort(([a], [b]) => compare(a, b)));
    const settingsChanged =
      settings !== undefined && JSON.stringify(settings) !== JSON.stringify(view.layout ?? null);
    const operations: Operation[] =
      Object.keys(nodes).length || settingsChanged
        ? [
            {
              kind: "updateViewLayout",
              viewId,
              ...(Object.keys(nodes).length ? { nodes } : {}),
              ...(settingsChanged ? { settings } : {}),
            },
          ]
        : [];
    onProgress?.({ stage: "finalizing" });
    return {
      operations,
      nodeCount: positions.size,
      edgeCount: 0,
      warnings: [...warnings],
      groupPlacement: {
        groups: groups.groups.size,
        arrangedRegions,
        retainedRegions,
        retainedNodeIds: [...retained].sort(compare),
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

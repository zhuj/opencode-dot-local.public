import { resolveConnectionPreferences } from "../connection-preferences.js";
import {
  type Bounds,
  type DiagramView,
  DomainError,
  type ModelDocument,
  type Profile,
} from "../contracts.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { projectView } from "../projections.js";
import {
  preferredLayout,
  typedDefaults,
  typedLayoutsForView,
  visibleLayoutDirection,
} from "../typed-layout/availability.js";
import type { TypedLayoutCell } from "../typed-layout/contracts.js";
import { oriented, typedLayoutContext } from "../typed-layout/engine.js";

const overlaps = (a: Bounds, b: Bounds, padding = 12) =>
  a.x < b.x + b.width + padding &&
  a.x + a.width + padding > b.x &&
  a.y < b.y + b.height + padding &&
  a.y + a.height + padding > b.y;

/** Stable insertion: existing bodies, port envelopes, and saved route corridors never move. */
export function placeAddedOccurrences(
  document: ModelDocument,
  profile: Profile,
  before: DiagramView,
  candidate: DiagramView,
): { view: DiagramView; warnings: string[] } {
  const view = structuredClone(candidate),
    staged = { ...document, views: { ...document.views, [view.id]: view } };
  const projection = projectView(staged, profile, view.id),
    ports = portsForView(staged, profile, projection);
  const envelope = (id: string) => nodePortLayoutBounds(view.nodes[id]!, ports.get(id));
  const additions = Object.keys(view.nodes)
    .filter((id) => !Object.hasOwn(before.nodes, id))
    .sort();
  const occupied = Object.keys(before.nodes)
    .filter((id) => Object.hasOwn(view.nodes, id))
    .map(envelope);
  const corridors: Bounds[] = [];
  for (const edge of Object.values(before.edges)) {
    const source = before.nodes[edge.sourceOccurrenceId],
      target = before.nodes[edge.targetOccurrenceId];
    if (!source || !target || !edge.routingPoints?.length) continue;
    const points = [
      { x: source.x + source.width / 2, y: source.y + source.height / 2 },
      ...edge.routingPoints,
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
    ];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      corridors.push({
        x: Math.min(a.x, b.x) - 8,
        y: Math.min(a.y, b.y) - 8,
        width: Math.abs(a.x - b.x) + 16,
        height: Math.abs(a.y - b.y) + 16,
      });
    }
  }
  const available = typedLayoutsForView(profile, projection.viewTypeId);
  const definition = preferredLayout(available, view.layout);
  const cells = new Map<string, TypedLayoutCell>();
  if (definition) {
    const defaults = typedDefaults(definition, view.layout);
    const direction = visibleLayoutDirection(
      view.layout?.direction ?? defaults.direction,
      "relationDirection" in defaults
        ? defaults.relationDirection
        : resolveConnectionPreferences(view.layout).relationDirection,
    );
    const arrangement = definition.arrange({
      ...typedLayoutContext(staged, profile, view.id),
      visibleDirection: direction,
    });
    for (const cell of oriented(arrangement.cells, definition.defaultDirection, direction))
      cells.set(cell.id, cell);
  }
  const spacing = Math.max(24, view.layout?.spacing ?? 72),
    warnings: string[] = [];
  for (const id of additions) {
    const node = view.nodes[id]!,
      box = envelope(id);
    const prior = before.generation?.retired.nodes.find((value) => value.occurrence.id === id);
    const blockers = [...occupied, ...corridors];
    if (prior && !blockers.some((other) => overlaps(box, other))) {
      occupied.push(box);
      continue;
    }
    if (prior && view.nodeHints?.[id]?.pinned)
      throw new DomainError(
        "VIEW_PLACEMENT_PINNED",
        "A returning pinned occurrence has no free space at its saved position. Resolve that collision or explicitly unpin it before applying.",
        [],
        409,
      );
    const neighbors = Object.values(view.edges)
      .flatMap((edge) =>
        edge.sourceOccurrenceId === id
          ? [edge.targetOccurrenceId]
          : edge.targetOccurrenceId === id
            ? [edge.sourceOccurrenceId]
            : [],
      )
      .filter((other) => Object.hasOwn(before.nodes, other) && Object.hasOwn(view.nodes, other));
    const related = [...new Set(neighbors)].sort();
    const cell = cells.get(id),
      anchorId = related[0],
      anchor = anchorId && view.nodes[anchorId],
      anchorCell = anchorId && cells.get(anchorId);
    let preferred = { x: box.x, y: box.y };
    if (anchor) {
      const dx = cell && anchorCell ? Math.sign(cell.column - anchorCell.column) : 1;
      const dy = cell && anchorCell ? Math.sign(cell.row - anchorCell.row) : 0;
      preferred = {
        x: anchor.x + dx * ((dx < 0 ? box.width : anchor.width) + spacing),
        y: anchor.y + dy * ((dy < 0 ? box.height : anchor.height) + spacing),
      };
    }
    const stepX = box.width + spacing,
      stepY = box.height + spacing;
    let placed: Bounds | undefined;
    for (let ring = 0; ring <= 24 && !placed; ring++)
      for (let y = -ring; y <= ring && !placed; y++)
        for (let x = -ring; x <= ring; x++) {
          if (ring && Math.max(Math.abs(x), Math.abs(y)) !== ring) continue;
          const candidate = { ...box, x: preferred.x + x * stepX, y: preferred.y + y * stepY };
          if (
            [
              candidate.x,
              candidate.y,
              candidate.x + candidate.width,
              candidate.y + candidate.height,
            ].some((value) => Math.abs(value) > 1_000_000)
          )
            continue;
          if (!blockers.some((other) => overlaps(candidate, other))) {
            placed = candidate;
            break;
          }
        }
    if (!placed) {
      const x =
        Math.max(
          0,
          ...occupied.map((value) => value.x + value.width),
          ...corridors.map((value) => value.x + value.width),
        ) + spacing;
      placed = { ...box, x, y: 0 };
      if (x + box.width > 1_000_000)
        throw new DomainError(
          "VIEW_PLACEMENT_LIMIT",
          "No protected free space remains. Review a smaller scope or rebuild the layout.",
        );
      warnings.push(
        "Some additions use a separate overflow area because protected placement had no nearby free space.",
      );
    }
    node.x += placed.x - box.x;
    node.y += placed.y - box.y;
    occupied.push(placed);
  }
  return { view, warnings: [...new Set(warnings)] };
}

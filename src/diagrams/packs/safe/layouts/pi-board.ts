import type { TypedLayoutNode, TypedViewLayout } from "../../../typed-layout/contracts.js";
import { compareLayoutIds, layoutItem, layoutValue } from "../../../typed-layout/graph.js";
import { alignedMatrixCells } from "./ordering.js";
import {
  laneRow,
  mergeOccurrenceClaims,
  nativeSafeEdge,
  ownershipWarnings,
  planningViews,
  safeEdge,
  safeKind,
  safeLayoutSources,
  teamOwnership,
} from "./shared.js";

function explicitStart(node: TypedLayoutNode): number | undefined {
  const value = node.entity.properties[node.systemId === "dot-local" ? "startsOn" : "startDate"];
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T|$)/u.test(value)) return;
  const date = Date.parse(value);
  return Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === value.slice(0, 10)
    ? date
    : undefined;
}

export const safePiBoard: TypedViewLayout = {
  id: "safe.pi-board",
  version: 2,
  systemId: "safe",
  label: "PI and iteration planning board",
  defaultDirection: "right",
  description:
    "Use explicitly recorded PIs and iterations as columns and explicit team ownership as lanes. Multiple or missing assignments remain shared or unassigned; dependencies never invent dates.",
  viewTypes: [...planningViews, "ai-native-arts-and-teams", "work"],
  documentation: safeLayoutSources,
  arrange(context) {
    const nodes = new Map(context.nodes.map((node) => [node.id, node]));
    const pis = new Map<string, TypedLayoutNode>(),
      iterations = new Map<string, TypedLayoutNode>();
    const starts = new Map<string, Set<number>>();
    for (const node of context.nodes) {
      const kind = safeKind(node);
      if (kind !== "pi" && kind !== "iteration") continue;
      const map = kind === "pi" ? pis : iterations,
        existing = map.get(node.entity.id);
      if (!existing || compareLayoutIds(node.id, existing.id) < 0) map.set(node.entity.id, node);
      const date = explicitStart(node),
        values = starts.get(node.entity.id) ?? new Set<number>();
      if (date !== undefined) values.add(date);
      starts.set(node.entity.id, values);
    }
    const chronological = (left: string, right: string) => {
      const a = layoutValue(starts, left),
        b = layoutValue(starts, right);
      const first = a.size === 1 ? layoutItem([...a], 0) : Number.POSITIVE_INFINITY;
      const second = b.size === 1 ? layoutItem([...b], 0) : Number.POSITIVE_INFINITY;
      return first === second ? compareLayoutIds(left, right) : first < second ? -1 : 1;
    };
    const parents = new Map([...iterations.keys()].map((id) => [id, new Set<string>()]));
    const scopes = new Map(context.nodes.map((node) => [node.id, new Set<string>()]));
    for (const edge of context.edges) {
      const from = nodes.get(edge.source),
        to = nodes.get(edge.target);
      if (!from || !to) continue;
      const sourceKind = safeKind(from),
        targetKind = safeKind(to);
      if (safeEdge(edge, "schedules") && sourceKind === "pi" && targetKind === "iteration")
        layoutValue(parents, to.entity.id).add(from.entity.id);
      if (
        nativeSafeEdge(edge, "rel-safe_iteration-pi") &&
        sourceKind === "iteration" &&
        targetKind === "pi"
      )
        layoutValue(parents, from.entity.id).add(to.entity.id);
      if (
        safeEdge(edge, "plans", "schedules") &&
        (sourceKind === "pi" || sourceKind === "iteration") &&
        targetKind !== "pi" &&
        targetKind !== "iteration"
      )
        layoutValue(scopes, to.id).add(`${sourceKind}:${from.entity.id}`);
      if (
        nativeSafeEdge(
          edge,
          "rel-safe_assignment-pi",
          "rel-safe_assignment-iteration",
          "rel-safe_objective-pi",
          "rel-safe_risk-pi",
        ) &&
        (targetKind === "pi" || targetKind === "iteration")
      )
        layoutValue(scopes, from.id).add(`${targetKind}:${to.entity.id}`);
    }
    mergeOccurrenceClaims(context, scopes);
    for (const edge of context.edges)
      if (nativeSafeEdge(edge, "rel-safe_assignment-feature", "rel-safe_assignment-workItem"))
        for (const scope of scopes.get(edge.source) ?? []) scopes.get(edge.target)?.add(scope);
    mergeOccurrenceClaims(context, scopes);

    const columns = new Map<string, number>(),
      piHeaders = new Map<string, number>();
    let nextColumn = 1;
    for (const id of [...pis.keys()].sort(chronological)) {
      const beginning = nextColumn++;
      columns.set(`pi:${id}`, beginning);
      for (const iteration of [...iterations.keys()]
        .filter((key) => layoutValue(parents, key).size === 1 && layoutValue(parents, key).has(id))
        .sort(chronological))
        columns.set(`iteration:${iteration}`, nextColumn++);
      piHeaders.set(id, Math.floor((beginning + nextColumn - 1) / 2));
    }
    // An iteration with no unique PI remains an explicitly named, separate timebox.
    for (const id of [...iterations.keys()]
      .filter((key) => layoutValue(parents, key).size !== 1)
      .sort(chronological))
      columns.set(`iteration:${id}`, nextColumn++);
    const sharedColumn = nextColumn++,
      unassignedColumn = nextColumn;
    const organizationColumns = new Map<string, Set<number>>();
    for (const edge of context.edges) {
      const source = nodes.get(edge.source),
        target = nodes.get(edge.target);
      if (!source || !target) continue;
      const parent =
        safeEdge(edge, "schedules") &&
        ["art", "solutionTrain"].includes(safeKind(source) ?? "") &&
        safeKind(target) === "pi"
          ? source
          : nativeSafeEdge(edge, "rel-safe_pi-art") &&
              safeKind(source) === "pi" &&
              safeKind(target) === "art"
            ? target
            : undefined;
      const pi = parent === source ? target : source;
      if (!parent) continue;
      const values = organizationColumns.get(parent.entity.id) ?? new Set<number>();
      values.add(layoutValue(piHeaders, pi.entity.id));
      organizationColumns.set(parent.entity.id, values);
    }
    let ambiguous = 0;
    const placement = new Map(
      context.nodes.map((node) => {
        const kind = safeKind(node);
        if (kind === "pi") return [node.id, layoutValue(piHeaders, node.entity.id)] as const;
        if (kind === "iteration")
          return [node.id, layoutValue(columns, `iteration:${node.entity.id}`)] as const;
        if (kind === "agileTeam") return [node.id, 0] as const;
        const associatedPis = organizationColumns.get(node.entity.id);
        if (associatedPis?.size)
          return [
            node.id,
            Math.floor((Math.min(...associatedPis) + Math.max(...associatedPis)) / 2),
          ] as const;
        const assigned = [...layoutValue(scopes, node.id)],
          iterationScopes = assigned.filter((scope) => scope.startsWith("iteration:"));
        const piScopes = assigned.filter((scope) => scope.startsWith("pi:"));
        if (iterationScopes.length === 1) {
          const iterationScope = layoutItem(iterationScopes, 0);
          const iterationParents = layoutValue(parents, iterationScope.slice("iteration:".length));
          if (
            piScopes.length === 0 ||
            (iterationParents.size === 1 &&
              piScopes.every((scope) => iterationParents.has(scope.slice(3))))
          )
            return [node.id, layoutValue(columns, iterationScope)] as const;
        } else if (iterationScopes.length === 0 && piScopes.length === 1)
          return [node.id, layoutValue(columns, layoutItem(piScopes, 0))] as const;
        if (assigned.length) {
          ambiguous++;
          return [node.id, sharedColumn] as const;
        }
        return [node.id, unassignedColumn] as const;
      }),
    );
    const { owners, teams } = teamOwnership(context);
    const unknownDates = [...pis.keys(), ...iterations.keys()].filter(
      (id) => layoutValue(starts, id).size !== 1,
    ).length;
    const unscopedIterations = [...parents.values()].filter((values) => values.size !== 1).length;
    const cells = alignedMatrixCells(
      context,
      (node) => layoutValue(placement, node.id),
      (node) =>
        safeKind(node) === "pi"
          ? -2
          : safeKind(node) === "iteration"
            ? -1
            : ["art", "portfolio", "solutionTrain"].includes(safeKind(node) ?? "")
              ? -3
              : laneRow(owners, teams, node.id),
      context.edges.map((edge) => ({
        source: edge.source,
        target: edge.target,
        weight:
          safeEdge(edge, "dependsOn", "contributesTo", "decomposesInto") ||
          nativeSafeEdge(edge, "rel-safe_assignment-feature", "rel-safe_assignment-workItem")
            ? 3
            : 1,
      })),
    );
    // Headers share a baseline across columns. Only actual occurrences occupying
    // the same header cell require additional stack slots; content lanes keep their tracks.
    const headerSlots = new Map<string, number>();
    for (const cell of [...cells].sort((a, b) => compareLayoutIds(a.id, b.id))) {
      if (cell.row < -3 || cell.row > -1) continue;
      const key = `${cell.row}:${cell.column}`,
        slot = headerSlots.get(key) ?? 0;
      cell.order = slot;
      headerSlots.set(key, slot + 1);
    }
    return {
      alignOrderSlots: true,
      cells,
      warnings: [
        ...ownershipWarnings(owners, context.nodes),
        ...(unknownDates
          ? [
              `${unknownDates} timebox(es) lack one valid explicit start date; those columns use stable identity order, not inferred chronology.`,
            ]
          : []),
        ...(unscopedIterations
          ? [
              `${unscopedIterations} iteration(s) have no unique visible PI parent and use separate columns.`,
            ]
          : []),
        ...(ambiguous
          ? [
              `${ambiguous} occurrence(s) have ambiguous explicit schedule assignments and use a shared schedule column.`,
            ]
          : []),
        "Columns express recorded planning scope, not duration or a calculated schedule. Unassigned objects remain outside timebox columns.",
      ],
    };
  },
};

export type LayoutScope = "all" | "visible" | "selection";

export function initialLayoutScope(
  filtered: boolean,
  requested?: "all" | "selection",
): LayoutScope {
  return requested === "selection" ? "selection" : filtered ? "visible" : "all";
}

/** Resolve occurrence scope without ever widening a missing or empty visible set. */
export function resolveLayoutScope(input: {
  scope: LayoutScope;
  viewNodeIds: readonly string[];
  visibleNodeIds?: readonly string[];
  selectedNodeIds: readonly string[];
  minimumNodes: 1 | 2;
  rootIds?: readonly string[];
}): { nodeIds?: string[]; error?: string } {
  const present = new Set(input.viewNodeIds);
  const candidates =
    input.scope === "all"
      ? input.viewNodeIds
      : input.scope === "visible"
        ? (input.visibleNodeIds ?? [])
        : input.selectedNodeIds;
  const ids = [...new Set(candidates)].filter((id) => present.has(id));
  const result = input.scope === "all" ? {} : { nodeIds: ids };
  if (!ids.length)
    return {
      ...result,
      error:
        input.scope === "visible"
          ? "No nodes are available in the filtered diagram. Change the filter or explicitly choose Entire view."
          : "No nodes are available in the chosen scope. Choose another scope before applying a layout.",
    };
  if (ids.length < input.minimumNodes)
    return {
      ...result,
      error:
        "Arranging needs at least two nodes in the chosen scope. Use Connections for one node, or choose another scope.",
    };
  const included = new Set(ids);
  if (input.rootIds?.some((id) => !included.has(id)))
    return {
      ...result,
      error:
        "The selected roots are outside the chosen scope. Choose roots within the filtered diagram or explicitly choose Entire view.",
    };
  return result;
}

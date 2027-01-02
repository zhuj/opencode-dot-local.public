import type {
  DiagramView,
  ModelSnapshot,
  Operation,
  Profile,
  ViewLayoutSettings,
  ViewSummary,
} from "../contracts.js";
import { ALL_VIEW_ID, getViewTypes, listViews, viewTypeFor } from "../projections.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import { isDynamicView } from "./view-presentation.js";

export interface ManagedView extends ViewSummary {
  systemId: string;
  systemLabel: string;
  typeLabel: string;
  category: string;
  parentName: string;
  dynamic: boolean;
  sourceCount: number;
  enabledSourceCount: number;
  layout: ViewLayoutSettings;
}
export interface ViewGroup {
  id: string;
  label: string;
  views: ManagedView[];
}
export interface ViewHierarchyRow {
  view: ManagedView;
  depth: number;
  parentId?: string;
  hasChildren: boolean;
  matches: boolean;
}
export interface ViewHierarchy {
  rows: ViewHierarchyRow[];
  matchCount: number;
}
export interface ViewPropertyDraft {
  name: string;
  viewTypeId: string;
  caption: string;
  direction: string;
  arrangement: string;
  spacing: string;
  routingSpace: string;
}
const layoutKeys = ["caption", "direction", "arrangement", "spacing", "routingSpace"] as const;
const propertyLabels: Partial<Record<keyof ViewPropertyDraft, string>> = {
  viewTypeId: "view type",
  routingSpace: "routing space",
};

export const viewDirectionOptions = [
  ["", "Automatic"],
  ["right", "Left → right"],
  ["left", "Right → left"],
  ["down", "Top → bottom"],
  ["up", "Bottom → top"],
] as const;

export function viewLayoutLabel(layout: ViewLayoutSettings): string {
  const arrangement =
    layout.preset === "typed"
      ? (typedViewLayouts.find((definition) => definition.id === layout.typedLayout?.id)?.label ??
        "Specialized layout")
      : layout.arrangement;
  return (
    [
      arrangement,
      layout.direction
        ? viewDirectionOptions.find(([value]) => value === layout.direction)?.[1]
        : undefined,
      layout.caption ? `Labels: ${layout.caption}` : undefined,
    ]
      .filter(Boolean)
      .join(" · ") || "Automatic"
  );
}

/** Deleting a view removes only its occurrences/layout; child views remain independent. */
export function viewDeletionConfirmation(
  snapshot: ModelSnapshot,
  viewId: string,
  discardChanges = false,
): string {
  if (viewId === ALL_VIEW_ID)
    throw new Error("All model is computed automatically and cannot be deleted.");
  const view = snapshot.document.views[viewId];
  if (!view) throw new Error("This view was already removed.");
  const children = Object.values(snapshot.document.views).filter(
    (child) => child.parentViewId === viewId,
  ).length;
  return (
    `Delete the view “${view.name}” and its layout? All shared objects and relationships remain in the model and its other views.` +
    (children
      ? ` ${children} child view${children === 1 ? "" : "s"} will remain without a parent view.`
      : "") +
    (discardChanges ? " Unsaved property changes for this view will be discarded." : "")
  );
}

/** A general view can contain several subsystems, so it has no single owner. */
export function managedViews(snapshot: ModelSnapshot, profile: Profile): ManagedView[] {
  return listViews(snapshot.document, profile).map((view) => {
    const type = viewTypeFor(profile, view.viewTypeId);
    const general = view.all || view.viewTypeId === "general";
    const saved = snapshot.document.views[view.id];
    const sources = saved?.sources ?? [];
    return {
      ...view,
      systemId: general ? "@general" : (type?.systemId ?? profile.id),
      systemLabel: general
        ? "General & shared"
        : (type?.systemLabel ?? type?.systemId ?? profile.label),
      typeLabel: type?.label ?? view.viewTypeId,
      category: type?.group ?? "",
      parentName:
        view.parentViewId === ALL_VIEW_ID
          ? "All model"
          : (snapshot.document.views[view.parentViewId ?? ""]?.name ?? view.parentViewId ?? ""),
      dynamic: isDynamicView(snapshot.document, view.id),
      sourceCount: sources.length,
      enabledSourceCount: sources.filter((source) => source.enabled !== false).length,
      layout: (view.all ? snapshot.document.allLayout?.layout : saved?.layout) ?? {},
    };
  });
}

const compare = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const compareViews = (a: ManagedView, b: ManagedView) =>
  Number(b.all) - Number(a.all) || compare(a.name, b.name) || compare(a.id, b.id);
function matchesView(view: ManagedView, words: readonly string[]): boolean {
  const haystack = [
    view.name,
    view.id,
    view.typeLabel,
    view.viewTypeId,
    view.systemLabel,
    view.systemId,
    view.category,
    view.parentName,
  ]
    .join(" ")
    .toLocaleLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function groupManagedViews(views: readonly ManagedView[], query = ""): ViewGroup[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<string, ViewGroup>();
  for (const view of views) {
    if (!matchesView(view, words)) continue;
    let group = groups.get(view.systemId);
    if (!group) {
      group = { id: view.systemId, label: view.systemLabel, views: [] };
      groups.set(view.systemId, group);
    }
    group.views.push(view);
  }
  for (const group of groups.values()) group.views.sort(compareViews);
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.id === "@general") - Number(a.id === "@general") ||
      compare(a.label, b.label) ||
      compare(a.id, b.id),
  );
}

/** Parentage crosses subsystem boundaries. Search retains the paths to matching views. */
export function hierarchyManagedViews(views: readonly ManagedView[], query = ""): ViewHierarchy {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const sorted = [...views].sort(compareViews),
    byId = new Map(sorted.map((view) => [view.id, view]));
  const children = new Map<string, ManagedView[]>(),
    roots: ManagedView[] = [];
  for (const view of sorted) {
    const parent = view.parentViewId;
    if (parent && parent !== view.id && byId.has(parent)) {
      const siblings = children.get(parent) ?? [];
      siblings.push(view);
      children.set(parent, siblings);
    } else roots.push(view);
  }
  const rows: ViewHierarchyRow[] = [],
    visited = new Set<string>();
  // The fallback retains orphaned or cyclic input during a live refresh. An
  // iterative traversal also handles deeply nested views without a call-stack limit.
  for (const root of [...roots, ...sorted]) {
    if (visited.has(root.id)) continue;
    const stack: { view: ManagedView; depth: number; parentId?: string }[] = [
      { view: root, depth: 0 },
    ];
    while (stack.length) {
      const entry = stack.pop()!;
      if (visited.has(entry.view.id)) continue;
      visited.add(entry.view.id);
      rows.push({ ...entry, hasChildren: false, matches: matchesView(entry.view, words) });
      const descendants = children.get(entry.view.id) ?? [];
      for (let index = descendants.length - 1; index >= 0; index--)
        if (!visited.has(descendants[index].id))
          stack.push({ view: descendants[index], depth: entry.depth + 1, parentId: entry.view.id });
    }
  }
  const included = new Set(rows.filter((row) => row.matches).map((row) => row.view.id));
  const matchCount = included.size;
  for (let index = rows.length - 1; index >= 0; index--) {
    const row = rows[index];
    if (included.has(row.view.id) && row.parentId) included.add(row.parentId);
  }
  const visible = rows.filter((row) => included.has(row.view.id));
  const branches = new Set(visible.map((row) => row.parentId));
  return {
    rows: visible.map((row) => ({ ...row, hasChildren: branches.has(row.view.id) })),
    matchCount,
  };
}

export function viewPropertyDraft(view: DiagramView): ViewPropertyDraft {
  return {
    name: view.name,
    viewTypeId: view.viewTypeId ?? "general",
    caption: view.layout?.caption ?? "",
    direction: view.layout?.direction ?? "",
    arrangement: view.layout?.arrangement ?? "",
    spacing: view.layout?.spacing === undefined ? "" : String(view.layout.spacing),
    routingSpace: view.layout?.routingSpace ?? "",
  };
}

export function sameViewPropertyDraft(a: ViewPropertyDraft, b: ViewPropertyDraft): boolean {
  return (
    a.name === b.name &&
    a.viewTypeId === b.viewTypeId &&
    layoutKeys.every((key) => a[key] === b[key])
  );
}

/** Save only edited fields; unrelated live changes and advanced layout settings survive. */
export function viewPropertyOperations(
  base: ModelSnapshot,
  latest: ModelSnapshot,
  viewId: string,
  draft: ViewPropertyDraft,
  profile: Profile,
): Operation[] {
  if (viewId === ALL_VIEW_ID)
    throw new Error(
      "All model is computed automatically. Create or duplicate a saved view to edit its properties.",
    );
  if (base.document.id !== latest.document.id)
    throw new Error("The model changed. Reopen Views to edit this model.");
  const original = base.document.views[viewId],
    current = latest.document.views[viewId];
  if (!original || !current)
    throw new Error("This view was removed. Close its properties to choose another view.");
  const name = draft.name.trim();
  if (!name || name.length > 120)
    throw new Error("Enter a view name between 1 and 120 characters.");
  if (
    !getViewTypes(profile).some((type) => type.id === draft.viewTypeId) &&
    draft.viewTypeId !== (original.viewTypeId ?? "general")
  )
    throw new Error("Choose an available view type.");
  const spacing = draft.spacing.trim() ? Number(draft.spacing) : undefined;
  if (spacing !== undefined && (!Number.isFinite(spacing) || spacing < 1 || spacing > 400))
    throw new Error("Spacing must be between 1 and 400, or empty for automatic.");
  for (const [key, allowed] of [
    ["caption", ["", "label", "type", "both", "hidden"]],
    ["direction", ["", "right", "left", "down", "up"]],
    ["arrangement", ["", "staggered", "banded"]],
    ["routingSpace", ["", "auto", "compact"]],
  ] as const)
    if (!(allowed as readonly string[]).includes(draft[key]))
      throw new Error(`Choose a valid ${propertyLabels[key] ?? key} setting.`);

  const before = viewPropertyDraft(original),
    now = viewPropertyDraft(current);
  const requested = { ...draft, name, spacing: spacing === undefined ? "" : String(spacing) };
  const changed = (key: keyof ViewPropertyDraft): boolean =>
    requested[key] !== before[key] && requested[key] !== now[key];
  const conflicts = (Object.keys(before) as (keyof ViewPropertyDraft)[]).filter(
    (key) => changed(key) && now[key] !== before[key],
  );
  if (conflicts.length)
    throw new Error(
      `These properties changed elsewhere: ${conflicts.map((key) => propertyLabels[key] ?? key).join(", ")}. Reload properties to review the latest values.`,
    );
  const operations: Operation[] = [];
  if (changed("name")) operations.push({ kind: "renameView", viewId, name });
  if (changed("viewTypeId"))
    operations.push({ kind: "setViewType", viewId, viewTypeId: draft.viewTypeId });
  if (layoutKeys.some(changed)) {
    const settings: ViewLayoutSettings = { ...current.layout };
    for (const key of layoutKeys)
      if (changed(key)) {
        if (requested[key] === "") delete settings[key];
        else if (key === "spacing") settings.spacing = spacing;
        else Object.assign(settings, { [key]: requested[key] });
      }
    operations.push({
      kind: "updateViewLayout",
      viewId,
      settings: Object.keys(settings).length ? settings : null,
    });
  }
  return operations;
}

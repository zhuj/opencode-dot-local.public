/** Expansion belongs to the editor, never to a shared view definition. */
export interface ViewTreeRow {
  view: { id: string };
  depth: number;
  parentId?: string;
  hasChildren: boolean;
}

interface PreferenceStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class ViewTreeState {
  private readonly collapsed = new Set<string>();

  constructor(
    private readonly key: string,
    private readonly storage?: PreferenceStore,
  ) {
    try {
      const saved: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
      if (Array.isArray(saved))
        for (const id of saved) if (typeof id === "string") this.collapsed.add(id);
    } catch {
      /* Keep tree navigation available if browser preferences cannot be read. */
    }
  }

  get collapsedIds(): ReadonlySet<string> {
    return this.collapsed;
  }
  isExpanded(id: string): boolean {
    return !this.collapsed.has(id);
  }
  setExpanded(id: string, expanded: boolean): void {
    if (expanded === this.isExpanded(id)) return;
    if (expanded) this.collapsed.delete(id);
    else this.collapsed.add(id);
    this.save();
  }
  expandAll(): void {
    this.collapsed.clear();
    this.save();
  }
  collapseAll(rows: readonly ViewTreeRow[]): void {
    this.collapsed.clear();
    for (const row of rows) if (row.hasChildren) this.collapsed.add(row.view.id);
    this.save();
  }
  reveal(rows: readonly ViewTreeRow[], id: string): void {
    let changed = false;
    for (const ancestor of viewTreeAncestors(rows, id))
      if (this.collapsed.delete(ancestor)) changed = true;
    if (changed) this.save();
  }
  private save(): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify([...this.collapsed]));
    } catch {
      /* Session state still works when browser storage is unavailable. */
    }
  }
}

interface ViewTreeAddress {
  readonly modelId: string;
  readonly viewId: string;
}

/** Observe actual opens, not deferred redraws, which can skip intermediate views. */
export class ViewTreeNavigation {
  private current?: ViewTreeAddress;
  private revealPending = false;

  open(address: ViewTreeAddress): void {
    if (this.current?.modelId === address.modelId && this.current.viewId === address.viewId) return;
    this.current = address;
    this.revealPending = true;
  }

  reveal(
    rows: readonly ViewTreeRow[],
    expansion: ViewTreeState,
    locate = false,
  ): string | undefined {
    if (!locate && !this.revealPending) return;
    const id = this.current?.viewId;
    if (!id || !rows.some((row) => row.view.id === id)) return;
    this.revealPending = false;
    expansion.reveal(rows, id);
    if (locate) return id;
  }
}

const states = new Map<string, ViewTreeState>();
export function viewTreeState(modelId: string, surface: "sidebar" | "manager"): ViewTreeState {
  const key = `model-studio.view-tree.v1:${JSON.stringify([modelId, surface])}`;
  let state = states.get(key);
  if (!state) {
    let storage: PreferenceStore | undefined;
    try {
      storage = globalThis.localStorage;
    } catch {
      /* Storage may be blocked. */
    }
    state = new ViewTreeState(key, storage);
    states.set(key, state);
  }
  return state;
}

/** Scroll offset to restore after a re-render: keep the position, clamped to the new content size. */
export function clampScrollPosition(
  requested: number,
  scrollSize: number,
  clientSize: number,
): number {
  const maximum = Math.max(0, scrollSize - clientSize);
  return Math.min(Math.max(0, requested), maximum);
}

/** Reveal one row without scrolling ancestors of the Views pane. Bounds are relative to the viewport. */
export function viewTreeScrollOffset({
  position,
  scrollSize,
  clientSize,
  targetStart,
  targetEnd,
}: {
  readonly position: number;
  readonly scrollSize: number;
  readonly clientSize: number;
  readonly targetStart: number;
  readonly targetEnd: number;
}): number {
  const before = targetStart < 0;
  const after = targetEnd > clientSize;
  if (before === after) return position;
  const delta = before ? targetStart : targetEnd - clientSize;
  return clampScrollPosition(position + delta, scrollSize, clientSize);
}

/** Rows already have normalized parentage, including orphan/cycle fallback roots. */
export function viewTreeAncestors(rows: readonly ViewTreeRow[], id: string): string[] {
  const byId = new Map(rows.map((row) => [row.view.id, row]));
  const ancestors: string[] = [],
    visited = new Set([id]);
  let parent = byId.get(id)?.parentId;
  while (parent && !visited.has(parent)) {
    ancestors.push(parent);
    visited.add(parent);
    parent = byId.get(parent)?.parentId;
  }
  return ancestors;
}

export function viewTreeFocusId(
  rows: readonly ViewTreeRow[],
  visible: ReadonlySet<string>,
  { currentId, focusedId }: { readonly currentId: string; readonly focusedId?: string },
): string | undefined {
  const desired = focusedId ?? currentId;
  if (visible.has(desired)) return desired;
  return (
    viewTreeAncestors(rows, desired).find((id) => visible.has(id)) ??
    (visible.has(currentId) ? currentId : rows[0]?.view.id)
  );
}

export function visibleViewTreeRows<T extends ViewTreeRow>(
  rows: readonly T[],
  collapsed: ReadonlySet<string>,
): T[] {
  let collapsedDepth = Infinity;
  return rows.filter((row) => {
    if (row.depth <= collapsedDepth) collapsedDepth = Infinity;
    if (row.depth > collapsedDepth) return false;
    if (row.hasChildren && collapsed.has(row.view.id)) collapsedDepth = row.depth;
    return true;
  });
}

/** Standard tree navigation; opening a view remains an explicit Enter/Space action. */
export function navigateViewTree(
  rows: readonly ViewTreeRow[],
  collapsed: ReadonlySet<string>,
  id: string,
  key: string,
  searching = false,
): { focusId?: string; expanded?: boolean } | undefined {
  const visible = visibleViewTreeRows(rows, searching ? new Set<string>() : collapsed);
  const index = visible.findIndex((row) => row.view.id === id),
    row = visible[index];
  if (!row) return;
  switch (key) {
    case "ArrowDown":
      return { focusId: visible[Math.min(index + 1, visible.length - 1)].view.id };
    case "ArrowUp":
      return { focusId: visible[Math.max(index - 1, 0)].view.id };
    case "Home":
      return { focusId: visible[0].view.id };
    case "End":
      return { focusId: visible.at(-1)!.view.id };
    case "ArrowRight":
      if (row.hasChildren && collapsed.has(id) && !searching)
        return { focusId: id, expanded: true };
      return { focusId: visible[index + 1]?.parentId === id ? visible[index + 1].view.id : id };
    case "ArrowLeft":
      if (row.hasChildren && !collapsed.has(id) && !searching)
        return { focusId: id, expanded: false };
      return { focusId: row.parentId ?? id };
  }
}

import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { ALL_VIEW_ID, getViewTypes } from "../projections.js";
import { confirmAction } from "./confirm-dialog.js";
import {
  groupManagedViews,
  hierarchyManagedViews,
  managedViews,
  sameViewPropertyDraft,
  type ViewPropertyDraft,
  viewDirectionOptions,
  viewLayoutLabel,
  viewPropertyDraft,
  viewPropertyOperations,
} from "./view-manager-state.js";
import { dynamicViewMarker, isDynamicView, viewAccessibleLabel } from "./view-presentation.js";
import {
  navigateViewTree,
  type ViewTreeState,
  viewTreeAncestors,
  viewTreeState,
  visibleViewTreeRows,
} from "./view-tree-state.js";
import { viewTypeOptions } from "./view-type-options.js";
import "./view-manager-ui.css";
import "./view-presentation.css";

interface ViewManagerContext {
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  visibleFilter?(): boolean;
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  openView(viewId: string, snapshot?: ModelSnapshot): Promise<void>;
  openViewInNewWindow?(viewId: string, modelId?: string): void;
  editSources(viewId: string): Promise<void>;
  deleteView(viewId: string, discardChanges: boolean): Promise<ModelSnapshot | undefined>;
  createView(): void;
  report(error: unknown): void;
}
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  className = "",
): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
}
function button(
  label: string,
  run: () => void,
  className = "button secondary compact",
): HTMLButtonElement {
  const result = element("button", label, className);
  result.type = "button";
  result.addEventListener("click", run);
  return result;
}
function viewName(element: HTMLElement, name: string, dynamic: boolean): void {
  element.textContent = name;
  if (dynamic) element.append(dynamicViewMarker());
  element.setAttribute("aria-label", viewAccessibleLabel(name, dynamic));
}

/** One model-wide hierarchy or subsystem table, with guarded view property edits. */
export class ViewManagerUI {
  private dialog?: HTMLDialogElement;
  private table?: HTMLTableElement;
  private search?: HTMLInputElement;
  private status?: HTMLElement;
  private feedback?: HTMLElement;
  private editor?: HTMLElement;
  private form?: HTMLFormElement;
  private fields?: Record<keyof ViewPropertyDraft, HTMLInputElement | HTMLSelectElement>;
  private notice?: HTMLElement;
  private saveButton?: HTMLButtonElement;
  private baseline?: ModelSnapshot;
  private selectedId?: string;
  private modelId = "";
  private observedDocument?: ModelSnapshot["document"];
  private observedViewId = "";
  private observedFiltered = false;
  private saving = false;
  private deleting = new Set<string>();
  private removed = new Map<string, string>();
  private collapsed = new Set<string>();
  private treeState?: ViewTreeState;
  private revealedViews = new Map<string, string>();
  private treeControls: HTMLButtonElement[] = [];
  private grouping: "hierarchy" | "subsystem" = "hierarchy";
  private tableRowLimit = 500;
  private returnFocus?: HTMLElement;
  private returnFocusHandler?: () => void;

  constructor(private readonly ctx: ViewManagerContext) {}

  open(viewId?: string, returnFocus?: () => void): void {
    if (this.dialog?.open) {
      if (viewId) void this.selectView(viewId);
      else this.search?.focus();
      return;
    }
    const snapshot = this.ctx.snapshot(),
      profile = this.ctx.profile();
    if (!snapshot || !profile) return;
    this.returnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    this.returnFocusHandler = returnFocus;
    if (this.modelId !== snapshot.document.id) this.collapsed.clear();
    this.modelId = snapshot.document.id;
    this.observedDocument = snapshot.document;
    this.observedViewId = this.ctx.viewId();
    this.treeState = viewTreeState(this.modelId, "manager");
    this.observedFiltered = !!this.ctx.visibleFilter?.();
    const dialog = element("dialog", "", "view-manager-dialog");
    dialog.id = "view-manager-dialog";
    dialog.setAttribute("aria-labelledby", "view-manager-title");
    dialog.setAttribute("aria-describedby", "view-manager-description");
    this.dialog = dialog;
    const header = element("header", "", "view-manager-header");
    const titles = element("div");
    const title = element("h2", "Views");
    title.id = "view-manager-title";
    const description = element(
      "p",
      `All views in ${snapshot.document.name}. Browse their hierarchy or group them by subsystem.`,
      "view-manager-description",
    );
    description.id = "view-manager-description";
    titles.append(title, description);
    const close = button("×", () => void this.requestClose(), "icon-button");
    close.id = "view-manager-close";
    close.title = "Close views";
    close.setAttribute("aria-label", "Close views");
    header.append(titles, close);

    const toolbar = element("div", "", "view-manager-toolbar");
    const searchLabel = element("label", "Search views");
    searchLabel.htmlFor = "view-manager-search";
    const search = element("input");
    search.type = "search";
    search.id = "view-manager-search";
    search.placeholder = "Name, type, subsystem, or ID…";
    search.autocomplete = "off";
    search.maxLength = 200;
    search.autofocus = true;
    this.search = search;
    search.addEventListener("input", () => {
      this.tableRowLimit = 500;
      this.renderTable();
    });
    const groupingLabel = element("label", "Group by");
    groupingLabel.htmlFor = "view-manager-grouping";
    const grouping = element("select");
    grouping.id = "view-manager-grouping";
    grouping.append(new Option("Hierarchy", "hierarchy"), new Option("Subsystem", "subsystem"));
    grouping.value = this.grouping;
    grouping.addEventListener("change", () => {
      this.grouping = grouping.value === "subsystem" ? "subsystem" : "hierarchy";
      this.renderTable();
    });
    const create = button("+ New view", () => {
      void this.requestClose().then((close) => {
        if (close) this.ctx.createView();
      });
    });
    create.id = "view-manager-new";
    toolbar.append(searchLabel, search, groupingLabel, grouping, create);
    const treeControls = element("div", "", "view-manager-tree-controls");
    this.treeControls = (["Expand all", "Collapse all"] as const).map((label, index) => {
      const control = button(label, () => {
        const current = this.ctx.snapshot(),
          currentProfile = this.ctx.profile();
        if (!current || !currentProfile) return;
        if (this.grouping === "hierarchy") {
          if (index === 0) this.treeState?.expandAll();
          else
            this.treeState?.collapseAll(
              hierarchyManagedViews(managedViews(current, currentProfile)).rows,
            );
        } else if (index === 0) this.collapsed.clear();
        else
          for (const group of groupManagedViews(managedViews(current, currentProfile)))
            this.collapsed.add(group.id);
        this.renderTable();
      });
      control.id = index === 0 ? "view-manager-expand-all" : "view-manager-collapse-all";
      treeControls.append(control);
      return control;
    });
    treeControls.append(
      element("span", "Use arrow keys to navigate the hierarchy.", "view-manager-tree-help"),
    );
    this.status = element("p", "", "view-manager-status");
    this.status.id = "view-manager-status";
    this.status.setAttribute("role", "status");
    const table = element("table", "", "view-manager-table");
    table.id = "view-manager-table";
    this.table = table;
    table.addEventListener("keydown", (event) => this.navigateTree(event));
    const caption = element(
      "caption",
      "View hierarchy, types, membership, sources, parent views, and layout settings. Expand or collapse subviews with the arrow beside a parent. Select Properties to edit a saved view, or Delete to remove only its view and layout.",
      "visually-hidden",
    );
    table.append(caption);
    const head = element("thead"),
      heading = element("tr");
    for (const label of [
      "View",
      "Type",
      "Objects / links",
      "Sources",
      "Parent",
      "Layout",
      "Actions",
    ]) {
      const cell = element("th", label);
      cell.scope = "col";
      heading.append(cell);
    }
    head.append(heading);
    table.append(head);
    const scroller = element("div", "", "view-manager-table-scroll");
    scroller.tabIndex = 0;
    scroller.setAttribute("role", "region");
    scroller.setAttribute("aria-label", "Views table");
    scroller.append(table);
    this.editor = element("section", "", "view-manager-editor");
    this.editor.hidden = true;
    this.editor.setAttribute("aria-label", "View properties");
    const content = element("div", "", "view-manager-content");
    content.append(scroller, this.editor);
    const footer = element("footer", "", "view-manager-footer");
    this.feedback = element("p", "", "view-properties-notice");
    this.feedback.id = "view-manager-feedback";
    this.feedback.setAttribute("role", "status");
    this.feedback.hidden = true;
    footer.append(this.feedback);
    footer.append(
      element(
        "p",
        "* marks a dynamic view. Counts are shown for manual views. Type filters retain hidden objects and their layout.",
      ),
    );
    dialog.append(header, toolbar, treeControls, this.status, content, footer);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      void this.requestClose();
    });
    dialog.addEventListener("close", () => {
      const focus = this.returnFocus;
      const returnFocus = this.returnFocusHandler;
      this.returnFocusHandler = undefined;
      this.dialog = undefined;
      this.table = undefined;
      this.search = undefined;
      this.editor = undefined;
      this.form = undefined;
      this.fields = undefined;
      this.baseline = undefined;
      this.selectedId = undefined;
      this.saving = false;
      this.feedback = undefined;
      this.notice = undefined;
      this.saveButton = undefined;
      this.observedDocument = undefined;
      this.deleting.clear();
      this.removed.clear();
      dialog.remove();
      if (returnFocus) returnFocus();
      else if (focus?.isConnected) focus.focus({ preventScroll: true });
    });
    document.body.append(dialog);
    this.renderTable();
    dialog.showModal();
    if (viewId) void this.selectView(viewId, false, snapshot);
  }

  refresh(): void {
    if (!this.dialog?.open || this.saving) return;
    const snapshot = this.ctx.snapshot();
    if (!snapshot || snapshot.document.id !== this.modelId) {
      this.dialog.close();
      return;
    }
    if (
      snapshot.document === this.observedDocument &&
      this.ctx.viewId() === this.observedViewId &&
      !!this.ctx.visibleFilter?.() === this.observedFiltered
    )
      return;
    const selectedWasMissing = !!this.selectedId && !this.observedDocument?.views[this.selectedId];
    this.observedDocument = snapshot.document;
    this.observedViewId = this.ctx.viewId();
    this.observedFiltered = !!this.ctx.visibleFilter?.();
    this.renderTable(snapshot);
    for (const [id, name] of this.removed)
      if (snapshot.document.views[id]) {
        this.removed.delete(id);
        this.showFeedback(
          `“${name}” is present again in the current model. Review the sync status before retrying deletion.`,
        );
      }
    if (!this.selectedId || this.selectedId === ALL_VIEW_ID) return;
    const current = snapshot.document.views[this.selectedId];
    if (!current) {
      for (const fieldset of this.form?.querySelectorAll("fieldset") ?? [])
        fieldset.disabled = true;
      if (this.notice && this.form) {
        this.notice.textContent =
          "This view is no longer in the current model. Its shared objects remain. Your unsaved draft is retained until you close these properties.";
        this.notice.hidden = false;
      }
      this.syncSave();
      return;
    }
    if (!this.form || !this.fields) {
      void this.selectView(this.selectedId, false, snapshot);
      return;
    }
    const title = this.editor?.querySelector<HTMLElement>("#view-properties-title");
    if (title) viewName(title, current.name, isDynamicView(snapshot.document, current.id));
    for (const fieldset of this.form.querySelectorAll("fieldset")) fieldset.disabled = false;
    const latest = viewPropertyDraft(current),
      before = this.baseline?.document.views[this.selectedId];
    if (before && sameViewPropertyDraft(viewPropertyDraft(before), latest)) {
      if (selectedWasMissing && this.notice) {
        this.notice.hidden = false;
        this.notice.classList.remove("is-error");
        this.notice.textContent = "This view is available again. Your property draft is preserved.";
      }
      this.syncSave();
      return;
    }
    if (this.dirty()) {
      if (this.notice) {
        this.notice.textContent =
          "These view properties changed while your draft was open. Your draft is preserved; saving checks for conflicting edits.";
        this.notice.hidden = false;
      }
    } else {
      this.baseline = snapshot;
      for (const key of Object.keys(this.fields) as (keyof ViewPropertyDraft)[])
        this.fields[key].value = latest[key];
      if (this.notice) {
        this.notice.hidden = false;
        this.notice.classList.remove("is-error");
        this.notice.textContent = "Properties updated to match the current model.";
      }
    }
    this.syncSave();
  }

  private draft(): ViewPropertyDraft | undefined {
    const fields = this.fields;
    return (
      fields && {
        name: fields.name.value,
        viewTypeId: fields.viewTypeId.value,
        caption: fields.caption.value,
        direction: fields.direction.value,
        arrangement: fields.arrangement.value,
        spacing: fields.spacing.value,
        routingSpace: fields.routingSpace.value,
      }
    );
  }
  private dirty(): boolean {
    const view = this.baseline?.document.views[this.selectedId ?? ""],
      draft = this.draft();
    return !!view && !!draft && !sameViewPropertyDraft(viewPropertyDraft(view), draft);
  }
  private async discard(): Promise<boolean> {
    return (
      !this.dirty() ||
      confirmAction({
        title: "Discard changes",
        message: "Discard unsaved view property changes?",
        confirmLabel: "Discard changes",
      })
    );
  }
  private async requestClose(): Promise<boolean> {
    if (this.saving || !(await this.discard())) return false;
    // The dialog may have been closed externally while the async confirm
    // was open; reporting success then would fire callers (create/sources/
    // openView) into the wrong context.
    if (!this.dialog?.open) return false;
    this.dialog.close();
    return true;
  }

  private renderTable(observed = this.ctx.snapshot()): void {
    const snapshot = observed,
      profile = this.ctx.profile(),
      table = this.table;
    if (!snapshot || !profile || !table) return;
    const focused =
      document.activeElement instanceof HTMLElement && table.contains(document.activeElement)
        ? document.activeElement
        : undefined;
    const focusedView = focused?.closest<HTMLElement>("[data-view-id]")?.dataset.viewId,
      focusedAction = focused?.dataset.action;
    for (const body of [...table.tBodies]) body.remove();
    const views = managedViews(snapshot, profile),
      query = this.search?.value ?? "",
      searching = !!query.trim();
    const hierarchy =
      this.grouping === "hierarchy" ? hierarchyManagedViews(views, query) : undefined;
    if (hierarchy && this.revealedViews.get(this.modelId) !== this.ctx.viewId()) {
      this.treeState?.reveal(hierarchyManagedViews(views).rows, this.ctx.viewId());
      this.revealedViews.set(this.modelId, this.ctx.viewId());
    }
    const treeRows = new Map(hierarchy?.rows.map((row) => [row.view.id, row]));
    const visibleRows = new Set(
      hierarchy
        ? visibleViewTreeRows(
            hierarchy.rows,
            searching ? new Set<string>() : (this.treeState?.collapsedIds ?? new Set<string>()),
          ).map((row) => row.view.id)
        : [],
    );
    const currentAncestors = new Set(
      hierarchy ? viewTreeAncestors(hierarchy.rows, this.ctx.viewId()) : [],
    );
    const groups = hierarchy
      ? hierarchy.rows.length
        ? [
            {
              id: "@hierarchy",
              label: "View hierarchy",
              views: hierarchy.rows.map((row) => row.view),
            },
          ]
        : []
      : groupManagedViews(views, query);
    table.dataset.grouping = this.grouping;
    table.setAttribute("role", hierarchy ? "treegrid" : "table");
    table.setAttribute("aria-label", hierarchy ? "View hierarchy" : "Views by subsystem");
    for (const control of this.treeControls) {
      control.disabled = searching || !groups.length;
      control.title = searching ? "Matching paths stay expanded during search" : "";
    }
    let visibleCount = 0;
    let renderedRows = 0;
    let skippedRows = 0;
    for (const group of groups) {
      visibleCount += group.views.length;
      const body = element("tbody");
      body.dataset.systemId = group.id;
      const expanded = !!hierarchy || !this.collapsed.has(group.id) || searching;
      if (!hierarchy) {
        const groupRow = element("tr", "", "view-manager-group");
        const cell = element("th");
        cell.scope = "rowgroup";
        cell.colSpan = 7;
        const toggle = button(
          `${expanded ? "⌄" : "›"} ${group.label} · ${group.views.length}`,
          () => {
            if (this.collapsed.has(group.id)) this.collapsed.delete(group.id);
            else this.collapsed.add(group.id);
            this.renderTable();
            this.table
              ?.querySelector<HTMLButtonElement>(
                `button[data-group-index="${groups.indexOf(group)}"]`,
              )
              ?.focus();
          },
          "view-manager-group-toggle",
        );
        toggle.dataset.groupIndex = String(groups.indexOf(group));
        toggle.setAttribute("aria-expanded", String(expanded));
        toggle.disabled = searching;
        cell.append(toggle);
        groupRow.append(cell);
        body.append(groupRow);
      }
      if (!hierarchy && !expanded) {
        table.append(body);
        continue;
      }
      for (const view of group.views) {
        if (renderedRows >= this.tableRowLimit) {
          skippedRows++;
          continue;
        }
        renderedRows++;
        const tree = treeRows.get(view.id);
        const dynamic =
          view.dynamic || (view.id === this.ctx.viewId() && !!this.ctx.visibleFilter?.());
        const row = element("tr");
        row.dataset.viewId = view.id;
        row.dataset.dynamicView = String(view.dynamic);
        row.hidden = !expanded;
        row.classList.toggle("is-editing", view.id === this.selectedId);
        const nameCell = element("td");
        const open = button("", () => void this.openView(view.id), "view-manager-name");
        viewName(open, view.name, view.dynamic);
        open.dataset.action = "open";
        open.title = `Open ${viewAccessibleLabel(view.name, view.dynamic)}`;
        if (view.id === this.ctx.viewId()) open.setAttribute("aria-current", "page");
        const name = element("div", "", "view-manager-name-content");
        name.append(open, element("code", view.id, "view-manager-id"));
        if (view.all) name.append(element("span", "Automatic", "view-manager-tag"));
        if (tree) {
          row.dataset.viewDepth = String(tree.depth);
          row.classList.toggle("is-context", !tree.matches);
          row.hidden = !visibleRows.has(view.id);
          row.setAttribute("aria-level", String(tree.depth + 1));
          const branchExpanded = this.treeState?.isExpanded(view.id) !== false || searching;
          if (tree.hasChildren) row.setAttribute("aria-expanded", String(branchExpanded));
          row.classList.toggle(
            "is-current-ancestor",
            !branchExpanded && currentAncestors.has(view.id),
          );
          const branch = element("div", "", "view-manager-tree-name");
          branch.style.paddingInlineStart = `${tree.depth * 18}px`;
          if (tree.hasChildren) {
            const toggle = button(
              branchExpanded ? "⌄" : "›",
              () => {
                this.treeState?.setExpanded(view.id, !branchExpanded);
                this.renderTable();
              },
              "view-manager-branch-toggle",
            );
            toggle.dataset.action = "toggle-children";
            toggle.setAttribute("aria-expanded", String(branchExpanded));
            toggle.disabled = searching;
            toggle.setAttribute(
              "aria-label",
              `${branchExpanded ? "Collapse" : "Expand"} subviews of ${view.name}`,
            );
            toggle.title = searching
              ? "Matching paths stay expanded during search"
              : `${branchExpanded ? "Collapse" : "Expand"} subviews`;
            branch.append(toggle);
          } else {
            const spacer = element("span", "", "view-manager-branch-spacer");
            spacer.setAttribute("aria-hidden", "true");
            branch.append(spacer);
          }
          if (!branchExpanded && currentAncestors.has(view.id))
            name.append(element("span", "Open view inside", "view-manager-tag"));
          if (!tree.matches) {
            const context = element("span", "Ancestor", "view-manager-tag");
            context.title = "Shown to keep the matching view’s hierarchy visible";
            name.append(context);
          }
          branch.append(name);
          nameCell.append(branch);
        } else nameCell.append(name);
        const type = element("td");
        type.append(
          element("span", view.typeLabel),
          element(
            "small",
            [hierarchy ? view.systemLabel : "", view.category].filter(Boolean).join(" · "),
            "view-manager-secondary",
          ),
        );
        const counts = element(
          "td",
          dynamic ? "Dynamic" : `${view.nodeCount} / ${view.edgeCount}`,
          "view-manager-counts",
        );
        const hidden = view.hiddenNodeCount + view.hiddenEdgeCount;
        if (hidden)
          counts.append(
            element(
              "small",
              dynamic ? "Filtered by type" : `${hidden} hidden by type`,
              "view-manager-secondary",
            ),
          );
        const sources = element(
          "td",
          view.all
            ? "All objects"
            : view.sourceCount
              ? `${view.enabledSourceCount} / ${view.sourceCount} enabled`
              : "Manual",
        );
        const parent = element("td", view.parentName || "—");
        parent.title = view.parentViewId ?? "No parent view";
        if (view.parentViewId && isDynamicView(snapshot.document, view.parentViewId))
          parent.append(dynamicViewMarker());
        const layout = element("td", viewLayoutLabel(view.layout));
        const actions = element("td"),
          controls = element("div", "", "view-manager-actions");
        if (this.ctx.openViewInNewWindow) {
          const openWindow = button("Open in new window", () => {
            try {
              this.ctx.openViewInNewWindow!(view.id, snapshot.document.id);
            } catch (error) {
              this.ctx.report(error);
            }
          });
          openWindow.dataset.action = "open-new-window";
          openWindow.setAttribute("aria-label", `Open ${view.name} in new window`);
          openWindow.title =
            "Open this view in another window and keep the current view and property edits.";
          controls.append(openWindow);
        }
        const edit = button(
          view.all ? "Details" : "Properties",
          () => void this.selectView(view.id),
        );
        edit.dataset.action = "edit";
        edit.setAttribute(
          "aria-label",
          `${view.all ? "Details" : "Edit properties"} for ${view.name}`,
        );
        controls.append(edit);
        if (!view.all) {
          const remove = button(
            "Delete…",
            () => void this.deleteView(view.id),
            "button secondary compact view-manager-delete",
          );
          remove.dataset.action = "delete";
          remove.setAttribute("aria-label", `Delete view ${view.name}`);
          remove.title = "Delete this view and layout. Shared objects remain.";
          remove.disabled = this.saving || this.deleting.has(view.id);
          controls.append(remove);
        }
        actions.append(controls);
        row.append(nameCell, type, counts, sources, parent, layout, actions);
        body.append(row);
      }
      table.append(body);
    }
    if (skippedRows > 0) {
      const body = element("tbody"),
        row = element("tr"),
        cell = element("td"),
        more = button(`Show more views (${renderedRows} shown, ${skippedRows} more)`, () => {
          this.tableRowLimit += 500;
          this.renderTable();
        });
      more.dataset.action = "show-more-views";
      cell.colSpan = 7;
      cell.append(more);
      row.append(cell);
      body.append(row);
      table.append(body);
    }
    if (!groups.length) {
      const body = element("tbody"),
        row = element("tr"),
        cell = element("td", "No views match your search.", "view-manager-empty");
      cell.colSpan = 7;
      row.append(cell);
      body.append(row);
      table.append(body);
    }
    if (this.status)
      this.status.textContent = hierarchy
        ? `${hierarchy.matchCount} of ${views.length} views · Hierarchy${hierarchy.rows.length > hierarchy.matchCount ? ` · ${hierarchy.rows.length - hierarchy.matchCount} ancestor${hierarchy.rows.length - hierarchy.matchCount === 1 ? "" : "s"} shown for context` : ""}`
        : `${visibleCount} of ${views.length} views · ${groups.length} subsystem groups`;
    if (focusedView && focusedAction) {
      const next = table.querySelector<HTMLButtonElement>(
        `tr[data-view-id="${CSS.escape(focusedView)}"] button[data-action="${CSS.escape(focusedAction)}"]`,
      );
      (next && !next.closest("tr")?.hidden && !next.disabled ? next : this.search)?.focus({
        preventScroll: true,
      });
    }
  }

  private navigateTree(event: KeyboardEvent): void {
    if (this.grouping !== "hierarchy" || event.altKey || event.ctrlKey || event.metaKey) return;
    const target =
      event.target instanceof HTMLElement
        ? event.target.closest<HTMLButtonElement>("button[data-action]")
        : undefined;
    if (!target || !["open", "toggle-children"].includes(target.dataset.action ?? "")) return;
    const id = target.closest<HTMLElement>("tr[data-view-id]")?.dataset.viewId;
    const snapshot = this.ctx.snapshot(),
      profile = this.ctx.profile();
    if (!id || !snapshot || !profile || !this.treeState) return;
    const query = this.search?.value ?? "";
    const rows = hierarchyManagedViews(managedViews(snapshot, profile), query).rows;
    const action = navigateViewTree(
      rows,
      this.treeState.collapsedIds,
      id,
      event.key,
      !!query.trim(),
    );
    if (!action) return;
    event.preventDefault();
    if (action.expanded !== undefined) {
      this.treeState.setExpanded(id, action.expanded);
      this.renderTable();
    }
    if (action.focusId) {
      const next = this.table?.querySelector<HTMLButtonElement>(
        `tr[data-view-id="${CSS.escape(action.focusId)}"] [data-action="open"]`,
      );
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  private showFeedback(message: string, error = false): void {
    if (!this.feedback) return;
    this.feedback.hidden = false;
    this.feedback.textContent = message;
    this.feedback.classList.toggle("is-error", error);
  }

  private async deleteView(id: string): Promise<void> {
    const view = this.ctx.snapshot()?.document.views[id];
    if (!view || this.saving || this.deleting.has(id)) return;
    this.deleting.add(id);
    try {
      const next = await this.ctx.deleteView(id, this.selectedId === id && this.dirty());
      if (!next || !this.dialog?.open) return;
      this.removed.set(id, view.name);
      this.refresh();
      if (this.selectedId === id) {
        this.baseline = undefined;
        this.fields = undefined;
        this.form = undefined;
        this.saveButton = undefined;
        this.editor?.querySelector("form")?.remove();
        this.notice = element(
          "p",
          "This view was removed from the working view list. Its shared objects and relationships remain. Changes synchronize in the background.",
          "view-properties-notice",
        );
        this.notice.setAttribute("role", "status");
        this.editor?.append(this.notice);
      }
      this.showFeedback(
        `“${view.name}” was removed from the working view list. Shared objects and relationships remain; changes synchronize in the background.`,
      );
      this.search?.focus({ preventScroll: true });
    } catch (error) {
      this.showFeedback(error instanceof Error ? error.message : String(error), true);
      this.ctx.report(error);
    } finally {
      this.deleting.delete(id);
      this.renderTable();
    }
  }

  private async openView(id: string): Promise<void> {
    if (!(await this.requestClose())) return;
    void this.ctx.openView(id, this.ctx.snapshot()).catch(this.ctx.report);
  }

  private async selectView(id: string, discard = true, observed?: ModelSnapshot): Promise<void> {
    if (this.saving || (discard && !(await this.discard()))) return;
    // Re-read after the async discard: the model may have changed while
    // the confirm was open, and the baseline must reflect current state.
    const snapshot = this.ctx.snapshot() ?? observed,
      profile = this.ctx.profile();
    if (!snapshot || !profile || !this.editor) return;
    const view = managedViews(snapshot, profile).find((view) => view.id === id);
    if (!view) return;
    this.baseline = snapshot;
    this.selectedId = id;
    this.fields = undefined;
    this.form = undefined;
    this.notice = undefined;
    this.saveButton = undefined;
    this.editor.hidden = false;
    this.editor.replaceChildren();
    this.renderTable(snapshot);
    const heading = element("div", "", "view-properties-heading");
    const title = element("h3");
    title.id = "view-properties-title";
    viewName(title, view.name, view.dynamic);
    const close = button(
      "×",
      async () => {
        if (this.saving || !(await this.discard())) return;
        this.editor!.hidden = true;
        this.selectedId = undefined;
        this.fields = undefined;
        this.form = undefined;
        this.renderTable();
        this.search?.focus();
      },
      "icon-button",
    );
    close.setAttribute("aria-label", "Close view properties");
    heading.append(title, close);
    this.editor.append(heading, element("code", id, "view-manager-id"));
    if (view.all) {
      this.editor.append(
        element(
          "p",
          "All model is computed automatically and always includes every object and relationship. Its name, type, and membership cannot be edited here.",
          "view-properties-help",
        ),
      );
      this.editor.append(button("Open all model", () => void this.openView(id)));
      close.focus();
      return;
    }

    const form = element("form");
    form.id = "view-properties-form";
    form.setAttribute("aria-labelledby", title.id);
    this.form = form;
    const fieldset = element("fieldset");
    fieldset.className = "view-properties-fields";
    const initial = viewPropertyDraft(snapshot.document.views[id]);
    const name = element("input");
    name.type = "text";
    name.id = "view-property-name";
    name.maxLength = 120;
    name.required = true;
    name.value = initial.name;
    const type = element("select");
    type.id = "view-property-type";
    type.append(...viewTypeOptions(getViewTypes(profile)));
    if (![...type.options].some((option) => option.value === initial.viewTypeId))
      type.append(new Option(`Unavailable: ${initial.viewTypeId}`, initial.viewTypeId));
    type.value = initial.viewTypeId;
    const label = (text: string, input: HTMLElement) => {
      const label = element("label", text);
      label.htmlFor = input.id;
      const field = element("div", "", "view-property-field");
      field.append(label, input);
      return field;
    };
    fieldset.append(label("Name", name), label("View type", type));
    fieldset.append(
      element(
        "p",
        "Changing the type preserves stored objects and layout. Objects outside that type remain hidden.",
        "view-properties-help",
      ),
    );
    const advanced = element("details", "", "view-properties-layout");
    advanced.append(element("summary", "Layout & labels"));
    const grid = element("div", "", "view-properties-layout-grid");
    const select = (
      key: keyof ViewPropertyDraft,
      id: string,
      values: readonly (readonly [string, string])[],
    ) => {
      const input = element("select");
      input.id = id;
      input.append(...values.map(([value, text]) => new Option(text, value)));
      input.value = initial[key];
      return input;
    };
    const caption = select("caption", "view-property-caption", [
      ["", "Subsystem default"],
      ["label", "Labels"],
      ["type", "Types"],
      ["both", "Labels and types"],
      ["hidden", "Hidden"],
    ]);
    const direction = select("direction", "view-property-direction", viewDirectionOptions);
    const arrangement = select("arrangement", "view-property-arrangement", [
      ["", "Automatic"],
      ["staggered", "Staggered"],
      ["banded", "Banded"],
    ]);
    const routingSpace = select("routingSpace", "view-property-routing-space", [
      ["", "Automatic"],
      ["auto", "Expanded when needed"],
      ["compact", "Compact"],
    ]);
    const spacing = element("input");
    spacing.type = "number";
    spacing.id = "view-property-spacing";
    spacing.min = "1";
    spacing.max = "400";
    spacing.step = "any";
    spacing.placeholder = "Automatic";
    spacing.value = initial.spacing;
    grid.append(
      label("Relationship labels", caption),
      label("Direction", direction),
      label("Arrangement", arrangement),
      label("Spacing", spacing),
      label("Routing space", routingSpace),
    );
    advanced.append(
      grid,
      element(
        "p",
        "Arrangement preferences apply the next time you run Schematic layout. Saving does not move objects.",
        "view-properties-help",
      ),
    );
    fieldset.append(advanced);
    const sources = button(
      `Edit sources${view.sourceCount ? ` (${view.sourceCount})` : ""}…`,
      () => {
        void this.requestClose().then((close) => {
          if (close) void this.ctx.editSources(id).catch(this.ctx.report);
        });
      },
    );
    sources.id = "view-property-sources";
    fieldset.append(sources);
    this.fields = {
      name,
      viewTypeId: type,
      caption,
      direction,
      arrangement,
      spacing,
      routingSpace,
    };
    this.notice = element("p", "", "view-properties-notice");
    this.notice.setAttribute("role", "status");
    this.notice.hidden = true;
    const actions = element("div", "", "view-properties-actions");
    const reset = button("Cancel changes", () => void this.selectView(id, false));
    reset.id = "cancel-view-properties";
    const reload = button("Reload properties", () => void this.selectView(id, false));
    reload.id = "reload-view-properties";
    const save = element("button", "Save properties", "button primary");
    save.type = "submit";
    save.id = "save-view-properties";
    this.saveButton = save;
    actions.append(reset, save);
    fieldset.append(this.notice, reload, actions);
    form.append(fieldset);
    form.addEventListener("input", () => this.syncSave());
    form.addEventListener("change", () => this.syncSave());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.save();
    });
    this.editor.append(form);
    this.syncSave();
    name.focus();
  }

  private syncSave(): void {
    if (this.saveButton)
      this.saveButton.disabled =
        this.saving || !this.ctx.snapshot()?.document.views[this.selectedId ?? ""] || !this.dirty();
  }

  private async save(): Promise<void> {
    const latest = this.ctx.snapshot(),
      profile = this.ctx.profile(),
      draft = this.draft();
    if (
      this.saving ||
      !latest ||
      !profile ||
      !draft ||
      !this.baseline ||
      !this.selectedId ||
      !this.form?.reportValidity()
    )
      return;
    const id = this.selectedId;
    try {
      const operations = viewPropertyOperations(this.baseline, latest, id, draft, profile);
      this.saving = true;
      this.syncSave();
      for (const fieldset of this.form.querySelectorAll("fieldset")) fieldset.disabled = true;
      if (this.notice) {
        this.notice.hidden = false;
        this.notice.textContent = "Saving properties…";
        this.notice.classList.remove("is-error");
      }
      const next = operations.length ? await this.ctx.submit(operations, latest) : latest;
      if (!next)
        throw new Error(
          "The properties could not be saved. Your draft is preserved. If the model changed, reload its properties and try again.",
        );
      this.saving = false;
      this.observedDocument = next.document;
      this.observedViewId = this.ctx.viewId();
      // A successful source receipt can arrive before the mounted profile refresh.
      // Keep the saved values visible instead of rebuilding the form from the old projection.
      void this.selectView(id, false, next);
      if (this.notice) {
        this.notice.hidden = false;
        this.notice.textContent = operations.length
          ? "Changes queued for synchronization. You can keep editing."
          : "These properties already match the current model.";
      }
      this.saveButton?.focus();
    } catch (error) {
      if (this.notice) {
        this.notice.hidden = false;
        this.notice.textContent = error instanceof Error ? error.message : String(error);
        this.notice.classList.add("is-error");
      }
    } finally {
      this.saving = false;
      for (const fieldset of this.form?.querySelectorAll("fieldset") ?? [])
        fieldset.disabled = false;
      this.syncSave();
    }
  }
}

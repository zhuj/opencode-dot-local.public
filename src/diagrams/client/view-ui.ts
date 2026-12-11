import type {
  DiagramDisplayOptions,
  ModelSnapshot,
  ObjectMatch,
  ObjectQuery,
  ObjectUsage,
  Operation,
  Profile,
  TypeOrigin,
  ViewMatch,
  ViewProjection,
} from "../contracts.js";
import { edgeKey, nodeKey } from "../glsp/wire.js";
import {
  compileViewSources,
  createGraphQuerySnapshot,
  type GraphQueryResult,
} from "../graph-query.js";
import {
  ALL_VIEW_ID,
  allowsEdgeType,
  allowsNodeType,
  entityCaption,
  getObjectUsage,
  getViewTypes,
  objectUsageSteps,
  projectView,
  relationshipCaption,
  viewTypeFor,
} from "../projections.js";
import { createQueryRunner } from "../query-runner.js";
import { selectionViewTypes } from "../view-prefill/index.js";
import type { DiagramCanvas } from "./canvas.js";
import { querySelectionOccurrences } from "./canvas-filter.js";
import { confirmAction } from "./confirm-dialog.js";
import { viewPreview } from "./diagram-preview.js";
import {
  type DynamicViewDialog,
  openViewFilterDialog,
  openViewSourcesDialog,
  type TransientViewFilter,
  type ViewFilterMode,
  type ViewFilterResult,
} from "./dynamic-view-ui.js";
import type { EditorAction } from "./editor-actions.js";
import { createUuid } from "./id.js";
import { pickIdentity } from "./identity-picker.js";
import { localIdentityProvider } from "./identity-picker-model.js";
import { disposeInformation, hasPinnedInformation, informationButton } from "./information-ui.js";
import { createLayoutProgress, type LayoutProgress } from "./layout-progress.js";
import { getDisplayOptions } from "./presentation-state.js";
import type { PreviewFocus } from "./preview-neighborhood.js";
import { logQueryFailure } from "./query-diagnostics.js";
import { LatestQueryTask } from "./query-task.js";
import { enhanceSearchableSelect } from "./searchable-select.js";
import { typeSelectOptions } from "./type-select-options.js";
import { viewDeletionConfirmation } from "./view-manager-state.js";
import { ViewManagerUI } from "./view-manager-ui.js";
import { prefillIncludeOperations } from "./view-prefill-state.js";
import { openViewPrefillDialog, ViewPrefillPanel } from "./view-prefill-ui.js";
import {
  dynamicViewMarker,
  isDynamicView,
  isDynamicViewReference,
  viewAccessibleLabel,
} from "./view-presentation.js";
import { ViewTreeContextMenu, type ViewTreeMenuOpener } from "./view-tree-context-menu.js";
import { purposeViewChoices, viewTypeHelp, viewTypeOptions } from "./view-type-options.js";
import "./usage-preview.css";
import "./view-presentation.css";
import type { IdleWorkScope } from "./idle-work.js";

interface ViewUIContext {
  idleWork: IdleWorkScope;
  snapshot(): ModelSnapshot | undefined;
  profile(): Profile | undefined;
  viewId(): string;
  visibleFilter?(): boolean;
  projection?(): ViewProjection | undefined;
  selection(): string[];
  canvas(): DiagramCanvas | undefined;
  ready(): boolean;
  submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
  openView(viewId: string, snapshot?: ModelSnapshot, selection?: string[]): Promise<void>;
  openViewInNewWindow?(viewId: string, modelId?: string): void;
  deactivate(): Promise<void>;
  report(error: unknown): void;
  notify(message: string): void;
  setFilter(result: ViewFilterResult | undefined): Promise<void> | void;
  refreshSources(viewId: string): Promise<void>;
  reviewSources?(viewId: string): Promise<void>;
  beforeFilter?(): boolean;
  revealTools?(): void;
  reviewStatements?(): void;
  openContextMenu?: ViewTreeMenuOpener;
}
type DialogMode = "create" | "rename" | "clone" | "selection" | "generate";
interface FindState {
  text: string;
  type: string;
  index: number;
}
const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
function text(tag: keyof HTMLElementTagNameMap, value: string, className = ""): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  return element;
}
function button(label: string, className: string, run: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.className = className;
  element.addEventListener("click", run);
  return element;
}
function query(type: string, value: string): ObjectQuery {
  const colon = type.indexOf(":");
  const kind = colon < 0 ? undefined : (type.slice(0, colon) as "node" | "edge");
  const typeId = colon < 0 ? "" : type.slice(colon + 1);
  return {
    ...(kind ? { kind } : {}),
    ...(typeId ? { type: typeId } : {}),
    ...(value.trim() ? { text: value.trim() } : {}),
  };
}
function graphId(match: ViewMatch): string {
  return match.kind === "node" ? nodeKey(match.occurrenceId) : edgeKey(match.occurrenceId);
}

function originLabel(type: TypeOrigin & { label: string }): string {
  const origin = type.systemLabel ?? type.systemId;
  return origin ? `${type.label} · ${origin}` : type.label;
}

/** Browsing/filter state stays local; saved source rules use guarded domain changes. */
export class ViewUI {
  private readonly manager: ViewManagerUI;
  private readonly treeMenu?: ViewTreeContextMenu;
  private key = "";
  private findStates = new Map<string, FindState>();
  private filterStates = new Map<string, TransientViewFilter>();
  private readonly findRunner = createQueryRunner();
  private readonly findTask = new LatestQueryTask<GraphQueryResult>();
  private findTimer?: ReturnType<typeof setTimeout>;
  private findToken = "";
  private findProgress?: LayoutProgress;
  private dynamicDialog?: DynamicViewDialog;
  private readonly browserRunner = createQueryRunner();
  private readonly browserTask = new LatestQueryTask<GraphQueryResult>();
  private browserTimer?: ReturnType<typeof setTimeout>;
  private browserToken = "";
  private browserMatches?: ObjectMatch[];
  private matches: ViewMatch[] = [];
  private browserSelected = new Set<string>();
  private browserLimit = 80;
  private optionToken = "";
  private browserOpen = false;
  private dialogState?: {
    mode: DialogMode;
    base: ModelSnapshot;
    sourceViewId: string;
    selection: string[];
    seeds?: string[];
    returnViewId?: string;
  };
  private prefillPanel?: ViewPrefillPanel;
  private dialogSaving = false;
  private pendingReveal?: {
    modelId: string;
    viewId: string;
    objectIds: string[];
    focusCanvas?: boolean;
  };
  private hoverTimer?: number;
  private closeTimer?: number;
  private hoverObject?: string;
  private dismissedHover?: string;
  private hoverElement?: Element;
  private hoverPoint = { x: 0, y: 0 };
  private popoverObject?: string;
  private popoverPinned = false;
  private popoverPoint = { x: 0, y: 0 };
  private popoverChecksum?: string;
  private popoverCountsHidden?: boolean;
  private popoverDisplay?: DiagramDisplayOptions;
  private previewObserver?: IntersectionObserver;
  private previewDraws = new Map<Element, () => void>();
  private returnFocus?: HTMLElement;
  private usageSerial = 0;
  private usageKeys = new WeakMap<HTMLElement, string>();
  private usageDisplays = new WeakMap<HTMLElement, DiagramDisplayOptions>();

  constructor(private readonly ctx: ViewUIContext) {
    for (const id of [
      "find-type",
      "object-type",
      "object-scope",
      "view-type",
      "view-preset",
      "view-filter-mode",
    ]) {
      enhanceSearchableSelect(el<HTMLSelectElement>(id));
    }
    this.manager = new ViewManagerUI({
      ...ctx,
      editSources: (id) => this.showSources(id),
      createView: () => this.showDialog("create"),
      deleteView: (id, discardChanges) => this.deleteView(id, discardChanges),
    });
    if (ctx.openContextMenu)
      this.treeMenu = new ViewTreeContextMenu(el("views"), {
        identity: () =>
          JSON.stringify([this.ctx.snapshot()?.document.id, this.ctx.snapshot()?.checksum]),
        name: (id) =>
          id === ALL_VIEW_ID ? "All model" : this.ctx.snapshot()?.document.views[id]?.name,
        actions: (id) => this.treeActions(id),
        openMenu: ctx.openContextMenu,
        notify: (message) => this.ctx.notify(message),
        report: (error) => this.ctx.report(error),
      });
    el("manage-views").addEventListener("click", () => this.manager.open());
    const manage = button("Manage views…", "", () => {
      el<HTMLDetailsElement>("view-menu").open = false;
      this.manager.open();
    });
    manage.id = "manage-views-menu";
    manage.setAttribute("aria-haspopup", "dialog");
    manage.setAttribute("aria-controls", "view-manager-dialog");
    (
      document.getElementById("view-navigation-actions") ??
      el("view-menu").querySelector(".view-menu-content")
    )?.prepend(manage);
    el("view-type-help").append(
      informationButton(
        () =>
          viewTypeHelp(
            this.ctx.profile()
              ? getViewTypes(this.ctx.profile()!).find(
                  (type) => type.id === el<HTMLSelectElement>("view-type").value,
                )
              : undefined,
          ),
        { label: "About view type" },
      ),
    );
    const visibility = button("Explain view visibility…", "button secondary", () =>
      this.explainVisibility(),
    );
    visibility.id = "view-visibility";
    el("view-policy").after(visibility);
    el<HTMLDialogElement>("view-dialog").addEventListener("close", () => {
      const state = this.dialogState;
      const returnViewId =
        state && state.base.document.id === this.ctx.snapshot()?.document.id
          ? state.returnViewId
          : undefined;
      disposeInformation(el("view-dialog"));
      this.prefillPanel?.dispose();
      this.prefillPanel = undefined;
      el("view-prefill-slot").replaceChildren();
      this.dialogState = undefined;
      if (returnViewId) this.focusTreeItem(returnViewId);
    });
    el<HTMLDialogElement>("view-dialog").addEventListener("cancel", (event) => {
      if (this.dialogSaving || hasPinnedInformation(el("view-dialog"))) event.preventDefault();
    });
    el("new-view").addEventListener("click", () => this.showDialog("create"));
    el("rename-view").addEventListener("click", () => this.showDialog("rename"));
    el("duplicate-view").addEventListener("click", () => this.showDialog("clone"));
    el("selection-view").addEventListener("click", () => this.showDialog("selection"));
    el("generalize-view").addEventListener("click", () => void this.setViewType("general"));
    el("delete-view").addEventListener(
      "click",
      () => void this.deleteView().catch(this.ctx.report),
    );
    el("view-sources").addEventListener("click", () => void this.showSources());
    el("prefill-view").addEventListener("click", () => void this.showPrefill());
    el("refresh-view-sources").addEventListener("click", () => {
      const state = this.state();
      if (!state || state.view.all) return;
      el<HTMLDetailsElement>("view-menu").open = false;
      this.cancelFind();
      this.findToken = "";
      void this.ctx.refreshSources(state.view.id).catch(this.ctx.report);
    });
    el("view-filter").addEventListener("click", () => this.showFilter());
    el("clear-view-filter").addEventListener("click", () => this.clearFilters());
    el("view-filter-mode").addEventListener("change", () => {
      const value = this.filterStates.get(this.key) ?? { sources: [], mode: "select" as const };
      this.filterStates.set(this.key, {
        ...value,
        mode: el<HTMLSelectElement>("view-filter-mode").value as ViewFilterMode,
      });
      this.refreshFind();
    });
    el("view-type").addEventListener(
      "change",
      () => void this.setViewType(el<HTMLSelectElement>("view-type").value),
    );
    el("cancel-view").addEventListener("click", () => el<HTMLDialogElement>("view-dialog").close());
    el("view-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.submitDialog();
    });
    el("view-preset").addEventListener("change", () => {
      this.dialogHelp();
      this.prefillPanel?.setViewType(el<HTMLSelectElement>("view-preset").value);
    });
    el("find-query").addEventListener("input", () => this.readFind());
    el("find-type").addEventListener("change", () => this.readFind());
    el("find-next").addEventListener("click", () => this.stepFind(1));
    el("find-previous").addEventListener("click", () => this.stepFind(-1));
    el("find-select").addEventListener("click", () => {
      if (this.ctx.ready())
        void this.ctx
          .canvas()
          ?.select(this.matches.map(graphId), { center: true })
          .catch(this.ctx.report);
    });
    el("find-clear").addEventListener("click", () => this.clearFind());
    el("find-query").addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.stepFind(event.shiftKey ? -1 : 1);
      }
    });
    for (const id of ["object-query", "object-type", "object-scope"]) {
      el(id).addEventListener(id === "object-query" ? "input" : "change", () => {
        this.browserLimit = 80;
        this.renderBrowser();
      });
    }
    el("add-selected-objects").addEventListener(
      "click",
      () => void this.include([...this.browserSelected]),
    );
    el("clear-object-selection").addEventListener("click", () => {
      this.browserSelected.clear();
      this.renderBrowser();
    });
    const reuse = button(
      "Choose existing objects…",
      "button secondary full-width",
      () => void this.chooseExisting().catch(this.ctx.report),
    );
    reuse.id = "choose-existing-objects";
    el("browser-actions").prepend(reuse);
    el("create-tab").addEventListener("click", () => this.showBrowser(false));
    el("browse-tab").addEventListener("click", () => this.showBrowser(true));
    for (const id of ["create-tab", "browse-tab"])
      el(id).addEventListener("keydown", (event) => {
        if (
          event.key === "ArrowLeft" ||
          event.key === "ArrowRight" ||
          event.key === "Home" ||
          event.key === "End"
        ) {
          event.preventDefault();
          this.showBrowser(event.key === "End" || (event.key !== "Home" && !this.browserOpen));
          el(this.browserOpen ? "browse-tab" : "create-tab").focus();
        }
      });
    const host = el("canvas-host");
    host.addEventListener("pointerover", (event) => this.pointerOver(event));
    host.addEventListener("pointerout", (event) => this.pointerOut(event));
    host.addEventListener("pointerdown", (event) => this.pointerDown(event), true);
    host.addEventListener("pointermove", (event) => {
      this.hoverPoint = { x: event.clientX, y: event.clientY };
    });
    const popover = el("usage-popover");
    popover.addEventListener("pointerenter", () => this.cancelCloseTimer());
    popover.addEventListener("pointerleave", (event) => {
      if (!this.popoverPinned && this.trigger(event.relatedTarget)?.id !== this.hoverObject) {
        this.hoverObject = undefined;
        this.hoverElement = undefined;
        this.dismissedHover = undefined;
      }
      this.scheduleClose();
    });
    popover.addEventListener("focusin", () => this.cancelCloseTimer());
    popover.addEventListener("focusout", () => this.scheduleClose());
    document.addEventListener("pointerdown", (event) => {
      const menu = el<HTMLDetailsElement>("view-menu");
      if (
        event.target instanceof Node &&
        !menu.contains(event.target) &&
        !(
          event.target instanceof Element &&
          event.target.closest(".searchable-select-popup, .information-panel")
        )
      )
        menu.open = false;
    });
    document.addEventListener(
      "keydown",
      (event) => {
        if (document.querySelector("dialog[open]")) return;
        if (
          event.key === "Escape" &&
          event.target instanceof Element &&
          event.target.closest(".searchable-select-popup, .information-panel")
        )
          return;
        if (event.key === "Escape" && !popover.hidden) {
          event.preventDefault();
          event.stopPropagation();
          this.closePopover();
          return;
        }
        if (event.key === "Escape") el<HTMLDetailsElement>("view-menu").open = false;
        if (
          (event.ctrlKey || event.metaKey) &&
          event.key.toLowerCase() === "f" &&
          this.ctx.snapshot()
        ) {
          // Explicit navigation cannot wait for optional panel maintenance after
          // a fresh view load. Initialize this panel before revealing/focusing it.
          event.preventDefault();
          this.render();
          this.ctx.revealTools?.();
          el<HTMLInputElement>("find-query").focus();
          el<HTMLInputElement>("find-query").select();
        }
        if (
          event.key === "Escape" &&
          (event.target === el("find-query") || event.target === el("find-type"))
        ) {
          event.preventDefault();
          this.clearFind();
        }
      },
      true,
    );
    window.addEventListener("resize", () => {
      if (!popover.hidden) this.positionPopover();
    });
  }

  private state(targetViewId = this.ctx.viewId()) {
    const snapshot = this.ctx.snapshot();
    const profile = this.ctx.profile();
    const viewId = targetViewId;
    if (
      !snapshot ||
      !profile ||
      (viewId !== ALL_VIEW_ID && !Object.hasOwn(snapshot.document.views, viewId))
    )
      return;
    return {
      snapshot,
      profile,
      view:
        (viewId === this.ctx.viewId() ? this.ctx.projection?.() : undefined) ??
        projectView(snapshot.document, profile, viewId),
    };
  }

  decorateTreeItem(item: HTMLElement): void {
    this.treeMenu?.decorate(item);
  }

  private focusTreeItem(viewId: string): void {
    const tree = el("views");
    const item =
      tree.querySelector<HTMLElement>(`[data-tree-view-id="${CSS.escape(viewId)}"]`) ??
      tree.querySelector<HTMLElement>('[data-tree-view-id][aria-selected="true"]');
    item?.focus({ preventScroll: true });
  }

  private treeActions(viewId: string): EditorAction[] {
    const state = this.state(viewId);
    if (!state) return [];
    const ready = this.ctx.ready() && !this.dialogSaving;
    const waiting = "Wait for the current edit to finish before changing views.";
    const savedOnly = state.view.all
      ? "All model is automatic. Its name and membership cannot be changed or deleted."
      : undefined;
    const action = (
      id: string,
      label: string,
      run: EditorAction["run"],
      options: { disabled?: boolean; description?: string; danger?: boolean } = {},
    ): EditorAction => ({
      id,
      label,
      run,
      group: options.danger ? "Remove" : "View",
      disabled: !ready || options.disabled,
      description: !ready ? waiting : options.description,
      danger: options.danger,
    });
    return [
      action("view-tree-open", "Open view", () => this.ctx.openView(viewId, state.snapshot), {
        disabled: viewId === this.ctx.viewId(),
        description:
          viewId === this.ctx.viewId()
            ? "This view is already open."
            : "Open this view on the canvas.",
      }),
      ...(this.ctx.openViewInNewWindow
        ? [
            action(
              "view-tree-open-new-window",
              "Open in new window",
              () => this.ctx.openViewInNewWindow!(viewId, state.snapshot.document.id),
              { description: "Keep the current view open and open this view in another window." },
            ),
          ]
        : []),
      action("view-tree-rename", "Rename…", () => this.showDialog("rename", undefined, viewId), {
        disabled: state.view.all,
        description: savedOnly,
      }),
      action(
        "view-tree-duplicate",
        "Duplicate…",
        () => this.showDialog("clone", undefined, viewId),
        { description: "Copy this view’s layout and references, then open the new copy." },
      ),
      action(
        "view-tree-properties",
        "View properties…",
        () =>
          this.manager.open(viewId, () => {
            if (this.ctx.snapshot()?.document.id === state.snapshot.document.id)
              this.focusTreeItem(viewId);
          }),
        { description: "Inspect or edit this view without opening it on the canvas." },
      ),
      action("view-tree-sources", "View sources…", () => this.showSources(viewId), {
        disabled: state.view.all,
        description: state.view.all
          ? "All model always includes every model object and relationship."
          : "Review this view’s source rules without changing the open view.",
      }),
      action("view-tree-delete", "Delete view…", () => this.deleteView(viewId), {
        disabled: state.view.all,
        description:
          savedOnly ??
          "Delete only this view and its layout. Shared objects and relationships remain.",
        danger: true,
      }),
    ];
  }

  private hasVisibleFilter(viewId = this.ctx.viewId()): boolean {
    return viewId === this.ctx.viewId() && this.ctx.visibleFilter?.() === true;
  }

  private hidesCounts(document: ModelSnapshot["document"], viewId: string): boolean {
    return isDynamicView(document, viewId) || this.hasVisibleFilter(viewId);
  }

  /** Update the open manager on local edits without rebuilding the surrounding panels. */
  refreshManager(): void {
    this.manager.refresh();
  }

  render(): void {
    this.treeMenu?.refresh();
    const state = this.state();
    el<HTMLButtonElement>("manage-views").disabled = !state;
    el<HTMLButtonElement>("manage-views-menu").disabled = !state;
    this.manager.refresh();
    el("projection-toolbar").hidden = !state;
    if (!state) {
      this.hidePopover();
      return;
    }
    const { snapshot, profile, view } = state;
    const key = JSON.stringify([snapshot.document.id, view.id]);
    if (key !== this.key) {
      this.key = key;
      this.browserSelected.clear();
      this.browserLimit = 80;
      this.viewChanging();
      const find = this.findStates.get(key) ?? { text: "", type: "", index: -1 };
      this.findStates.set(key, find);
      el<HTMLInputElement>("find-query").value = find.text;
      this.optionToken = "";
    }
    el<HTMLSelectElement>("view-filter-mode").value = this.filterStates.get(key)?.mode ?? "select";
    const optionToken = JSON.stringify([profile.id, profile.version, view.viewTypeId]);
    if (optionToken !== this.optionToken) {
      this.optionToken = optionToken;
      const findType = this.findStates.get(this.key)?.type ?? "";
      this.fillTypes(el("find-type"), profile, view);
      el<HTMLSelectElement>("find-type").value = findType;
      if (el<HTMLSelectElement>("find-type").selectedIndex < 0) {
        el<HTMLSelectElement>("find-type").value = "";
        this.findStates.get(this.key)!.type = "";
      }
      const existing = el<HTMLSelectElement>("object-type").value;
      this.fillTypes(el("object-type"), profile);
      el<HTMLSelectElement>("object-type").value = existing;
      if (el<HTMLSelectElement>("object-type").selectedIndex < 0)
        el<HTMLSelectElement>("object-type").value = "";
      const types = el<HTMLSelectElement>("view-type");
      types.replaceChildren(...viewTypeOptions(getViewTypes(profile)));
    }
    const types = el<HTMLSelectElement>("view-type");
    types.value = view.viewTypeId;
    types.disabled = view.all;
    types.title = view.all
      ? "All model always includes every object and relationship."
      : "Changing a view type preserves its objects and layout.";
    const hidden = view.hiddenNodeCount + view.hiddenEdgeCount;
    el("view-policy").textContent = view.all
      ? "Always complete · automatic"
      : hidden
        ? this.hidesCounts(snapshot.document, view.id)
          ? "Members hidden by type · retained in view"
          : `${hidden} hidden by type · retained in view`
        : "Shared objects · independent layout";
    el("view-policy").classList.toggle("has-hidden", hidden > 0);
    el("view-policy").title = view.all
      ? "One computed placement for every shared object. Saved views keep independent membership and layout."
      : "View type controls which retained members are visible. Manual membership, source queries, temporary filters, notation and layout are separate settings. Choose General to reveal members hidden by the view type.";
    el<HTMLButtonElement>("generalize-view").disabled = view.all || view.viewTypeId === "general";
    el<HTMLButtonElement>("delete-view").disabled = view.all;
    el<HTMLButtonElement>("view-sources").disabled = view.all || !this.ctx.ready();
    el<HTMLButtonElement>("prefill-view").disabled = view.all || !this.ctx.ready();
    el<HTMLButtonElement>("refresh-view-sources").disabled =
      view.all || !snapshot.document.views[view.id]?.sources?.length || !this.ctx.ready();
    el<HTMLButtonElement>("view-filter").disabled = !this.ctx.ready();
    this.selectionChanged();
    this.refreshFind();
    this.renderBrowser();
    for (const slot of document.querySelectorAll<HTMLElement>("[data-usage-object]"))
      this.fillUsageSection(slot);
    if (this.popoverObject && !el("usage-popover").hidden) {
      if (
        Object.hasOwn(snapshot.document.entities, this.popoverObject) ||
        Object.hasOwn(snapshot.document.relationships, this.popoverObject)
      ) {
        if (
          this.popoverChecksum !== snapshot.checksum ||
          this.popoverCountsHidden !== this.hidesCounts(snapshot.document, view.id) ||
          this.popoverDisplay !== getDisplayOptions(snapshot.document.id)
        )
          this.renderPopover();
      } else this.hidePopover();
    }
    this.flushReveal();
  }

  selectionChanged(): void {
    const count = this.ctx.selection().length;
    const control = el<HTMLButtonElement>("selection-view");
    control.disabled = count === 0 || count > 256 || !this.ctx.ready();
    control.title =
      count > 256
        ? "Select up to 256 occurrences, or duplicate the whole view."
        : "Reuse the selected objects and their connections in an independent view.";
  }
  rendered(): void {
    this.manager.refresh();
    const state = this.state();
    el<HTMLButtonElement>("view-sources").disabled = !state || state.view.all || !this.ctx.ready();
    el<HTMLButtonElement>("prefill-view").disabled = !state || state.view.all || !this.ctx.ready();
    el<HTMLButtonElement>("refresh-view-sources").disabled =
      !state ||
      state.view.all ||
      !state.snapshot.document.views[state.view.id]?.sources?.length ||
      !this.ctx.ready();
    el<HTMLButtonElement>("view-filter").disabled = !state || !this.ctx.ready();
    this.refreshFind();
    this.selectionChanged();
    if (this.browserOpen) this.renderBrowser();
    this.flushReveal();
  }
  viewChanging(): void {
    this.treeMenu?.close();
    this.cancelFind();
    this.findToken = "";
    this.browserTask.cancel();
    clearTimeout(this.browserTimer);
    this.browserTimer = undefined;
    this.browserToken = "";
    this.browserMatches = undefined;
    this.dynamicDialog?.close();
    this.dynamicDialog = undefined;
    void Promise.resolve(this.ctx.setFilter(undefined)).catch(this.ctx.report);
    this.hidePopover();
    this.hoverObject = undefined;
    this.hoverElement = undefined;
    this.dismissedHover = undefined;
  }

  private fillTypes(select: HTMLSelectElement, profile: Profile, view?: ViewProjection): void {
    select.replaceChildren(
      new Option("All types", ""),
      new Option("All nodes", "node:"),
      new Option("All relationships", "edge:"),
    );
    for (const kind of ["node", "edge"] as const) {
      const types = (kind === "node" ? profile.nodeTypes : profile.edgeTypes).filter(
        (type) =>
          !view ||
          view.all ||
          (kind === "node" ? allowsNodeType : allowsEdgeType)(profile, view.viewTypeId, type.id),
      );
      select.append(
        ...typeSelectOptions(types, {
          kind,
          prefix: `${kind}:`,
          fallbackSystemLabel: profile.label,
        }),
      );
    }
  }

  private readFind(): void {
    this.findStates.set(this.key, {
      text: el<HTMLInputElement>("find-query").value,
      type: el<HTMLSelectElement>("find-type").value,
      index: -1,
    });
    this.refreshFind();
  }
  private refreshFind(): void {
    const state = this.state(),
      find = this.findStates.get(this.key);
    const filters = this.filterStates.get(this.key) ?? { sources: [], mode: "select" as const };
    const active = (!!find && (!!find.text.trim() || !!find.type)) || filters.sources.length > 0;
    el("view-filter-controls").dataset.active = String(active);
    el("view-filter").title = active
      ? filters.mode === "visible"
        ? "Showing matches only. Edit the filter or clear it to restore the view."
        : "Find and filter matches are selected. Edit the filter to change the conditions."
      : "Filter the current view by type, properties, or jq.";
    el("clear-view-filter").hidden = !active;
    el<HTMLButtonElement>("find-clear").disabled = !find || (!find.text.trim() && !find.type);
    const token =
      state && active
        ? JSON.stringify([this.key, state.snapshot.checksum, filters, find?.text, find?.type])
        : "";
    if (!active || !state) {
      const changed = !!this.findToken;
      this.cancelFind();
      this.findToken = "";
      this.matches = [];
      this.ctx.canvas()?.setHighlights([]);
      el("find-count").textContent = "Type or text";
      el("view-filter-summary").textContent = "Show all members of this view";
      for (const id of ["find-previous", "find-next", "find-select"])
        el<HTMLButtonElement>(id).disabled = true;
      if (changed) void Promise.resolve(this.ctx.setFilter(undefined)).catch(this.ctx.report);
      return;
    }
    if (token === this.findToken) {
      for (const id of ["find-previous", "find-next", "find-select"])
        el<HTMLButtonElement>(id).disabled = !this.matches.length || !this.ctx.ready();
      return;
    }
    if (!this.ctx.ready() || this.ctx.beforeFilter?.() === false) return;
    this.cancelFind();
    this.findToken = token;
    this.matches = [];
    this.ctx.canvas()?.setHighlights([]);
    el("find-count").textContent = "Matching…";
    el("view-filter-summary").textContent = "Evaluating query…";
    for (const id of ["find-previous", "find-next", "find-select"])
      el<HTMLButtonElement>(id).disabled = true;
    const progress = createLayoutProgress(el("canvas-wrap"), {
      label: "Filtering view…",
      onCancel: () => this.clearFilters(),
    });
    this.findProgress = progress;
    this.findTimer = setTimeout(() => {
      this.findTimer = undefined;
      void this.findTask
        .run((signal) =>
          this.findRunner.run(
            createGraphQuerySnapshot(state.snapshot.document, state.profile, state.view.id),
            {
              expression: compileViewSources(state.profile, filters.sources, {
                empty: "all",
                quick: query(find?.type ?? "", find?.text ?? ""),
              }),
              resultKind: "selection",
            },
            {
              signal,
              onProgress: (stage) =>
                progress.update(
                  stage === "loading"
                    ? "Loading query engine…"
                    : stage === "queued"
                      ? "Waiting to filter…"
                      : "Matching view objects…",
                ),
            },
          ),
        )
        .then(async (result) => {
          if (
            !result ||
            token !== this.findToken ||
            this.state()?.snapshot.checksum !== state.snapshot.checksum
          )
            return;
          if (!result.selection) throw new Error("The query did not return a graph selection.");
          const occurrences = querySelectionOccurrences(state.view, result.selection);
          const objects = this.objectMatches(state, result);
          const byId = new Map(objects.map((match) => [`${match.kind}:${match.objectId}`, match]));
          this.matches = [
            ...occurrences.nodeIds.map((id) => ({
              ...byId.get(`node:${state.view.nodes[id].entityId}`)!,
              occurrenceId: id,
            })),
            ...occurrences.edgeIds.map((id) => ({
              ...byId.get(`edge:${state.view.edges[id].relationshipId}`)!,
              occurrenceId: id,
            })),
          ];
          if (find) find.index = -1;
          this.ctx.canvas()?.setHighlights(this.matches.map(graphId));
          await this.ctx.setFilter({
            ...occurrences,
            mode: filters.mode,
            modelId: state.snapshot.document.id,
            viewId: state.view.id,
            checksum: state.snapshot.checksum,
          });
          if (token !== this.findToken) return;
          const hideCounts = this.hidesCounts(state.snapshot.document, state.view.id);
          el("find-count").textContent = hideCounts
            ? this.matches.length
              ? "Matches found"
              : "No matches"
            : `${this.matches.length} ${this.matches.length === 1 ? "match" : "matches"}`;
          el("view-filter-summary").textContent = hideCounts
            ? filters.mode === "visible"
              ? "Showing matches and their relationship endpoints"
              : "Selecting matching objects"
            : `${filters.mode === "visible" ? "Showing" : "Selecting"} ${occurrences.nodeIds.length} nodes · ${occurrences.edgeIds.length} relationships${filters.mode === "visible" && occurrences.contextNodeIds.length ? ` · ${occurrences.contextNodeIds.length} endpoint nodes` : ""}${filters.mode === "visible" && occurrences.contextEdgeIds?.length ? ` · ${occurrences.contextEdgeIds.length} backing relationships` : ""}`;
          for (const id of ["find-previous", "find-next", "find-select"])
            el<HTMLButtonElement>(id).disabled = !this.matches.length || !this.ctx.ready();
        })
        .catch((error) => {
          if (
            token !== this.findToken ||
            !logQueryFailure(error, "Filtering view", state.snapshot, state.view.id)
          )
            return;
          el("find-count").textContent = "Query error";
          el("view-filter-summary").textContent =
            error instanceof Error ? error.message : String(error);
          this.ctx.report(error);
        })
        .finally(() => {
          progress.dispose();
          if (this.findProgress === progress) this.findProgress = undefined;
        });
    }, 140);
  }

  private cancelFind(): void {
    clearTimeout(this.findTimer);
    this.findTimer = undefined;
    this.findTask.cancel();
    this.findProgress?.dispose();
    this.findProgress = undefined;
  }

  /** Reveal a historical selection without letting a queued temporary filter hide it again. */
  async clearFilterForNavigation(): Promise<void> {
    const key = this.key,
      mode = this.filterStates.get(key)?.mode ?? "select";
    this.cancelFind();
    this.findToken = "";
    this.matches = [];
    this.filterStates.set(key, { sources: [], mode });
    this.findStates.set(key, { text: "", type: "", index: -1 });
    el<HTMLInputElement>("find-query").value = "";
    el<HTMLSelectElement>("find-type").value = "";
    this.ctx.canvas()?.setHighlights([]);
    await this.ctx.setFilter(undefined);
    if (this.key === key) this.refreshFind();
  }

  private clearFilters(): void {
    const mode = this.filterStates.get(this.key)?.mode ?? "select";
    this.filterStates.set(this.key, { sources: [], mode });
    this.clearFind();
    if (!el<HTMLDetailsElement>("find-menu").open) el("view-filter").focus({ preventScroll: true });
  }
  private stepFind(direction: 1 | -1): void {
    const find = this.findStates.get(this.key);
    if (!find || !this.matches.length || !this.ctx.ready()) return;
    find.index =
      find.index < 0
        ? direction === 1
          ? 0
          : this.matches.length - 1
        : (find.index + direction + this.matches.length) % this.matches.length;
    const match = this.matches[find.index];
    void this.ctx
      .canvas()
      ?.select([graphId(match)], { center: true })
      .catch(this.ctx.report);
    const state = this.state();
    el("find-count").textContent =
      state && this.hidesCounts(state.snapshot.document, state.view.id)
        ? "Match focused"
        : `${find.index + 1} of ${this.matches.length}`;
  }
  private clearFind(): void {
    el<HTMLInputElement>("find-query").value = "";
    el<HTMLSelectElement>("find-type").value = "";
    this.readFind();
    el("find-query").focus();
  }

  private objectMatches(
    state: NonNullable<ReturnType<ViewUI["state"]>>,
    result: GraphQueryResult,
  ): ObjectMatch[] {
    if (!result.selection) return [];
    const document = state.snapshot.document,
      profile = state.profile;
    const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
    const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
    return [
      ...result.selection.nodeIds.flatMap((id) => {
        const entity = document.entities[id];
        return entity
          ? [
              {
                kind: "node" as const,
                objectId: id,
                type: entity.type,
                label: entityCaption(entity, nodeTypes.get(entity.type), document),
              },
            ]
          : [];
      }),
      ...result.selection.edgeIds.flatMap((id) => {
        const edge = document.relationships[id];
        return edge
          ? [
              {
                kind: "edge" as const,
                objectId: id,
                type: edge.type,
                label: relationshipCaption(edge, edgeTypes.get(edge.type), profile.id),
              },
            ]
          : [];
      }),
    ].sort((a, b) => a.label.localeCompare(b.label) || a.objectId.localeCompare(b.objectId));
  }

  private async showSources(targetViewId = this.ctx.viewId()): Promise<void> {
    try {
      const modelId = this.ctx.snapshot()?.document.id;
      await this.ctx.deactivate();
      if (
        !modelId ||
        this.ctx.snapshot()?.document.id !== modelId ||
        !this.ctx.snapshot()?.document.views[targetViewId]
      )
        return;
      if (this.ctx.reviewSources) {
        await this.ctx.reviewSources(targetViewId);
        return;
      }
      const state = this.state();
      if (!state || targetViewId === ALL_VIEW_ID) return;
      const view = state.snapshot.document.views[targetViewId];
      if (!view) return;
      el<HTMLDetailsElement>("view-menu").open = false;
      this.dynamicDialog = openViewSourcesDialog({
        snapshot: state.snapshot,
        profile: state.profile,
        viewId: view.id,
        viewName: view.name,
        sources: view.sources ?? [],
        save: async (sources) =>
          !!(await this.ctx.submit(
            [{ kind: "setViewSources", viewId: view.id, sources }],
            state.snapshot,
          )),
      });
    } catch (error) {
      this.ctx.report(error);
    }
  }

  private async showPrefill(): Promise<void> {
    try {
      await this.ctx.deactivate();
      // Canvas readiness can precede the deferred first panel render. Establish
      // the current view key before opening a dialog that viewChanging closes.
      this.render();
      const state = this.state();
      if (!state || state.view.all || !this.ctx.ready()) return;
      el<HTMLDetailsElement>("view-menu").open = false;
      this.dynamicDialog = openViewPrefillDialog({
        snapshot: state.snapshot,
        profile: state.profile,
        viewId: state.view.id,
        selectedObjectIds: this.ctx.selection().flatMap((id) => {
          const node = state.view.nodes[id.slice(5)];
          return node ? [node.entityId] : [];
        }),
        currentSnapshot: () => this.ctx.snapshot(),
        currentProfile: () => this.ctx.profile(),
        apply: async (operations, base) => {
          const next = await this.ctx.submit(operations, base);
          if (next) this.ctx.notify("The view now references the matching existing objects.");
          return !!next;
        },
      });
    } catch (error) {
      this.ctx.report(error);
    }
  }

  private showFilter(): void {
    // Filtering can be opened before deferred panel maintenance has initialized
    // this model/view key. Bind the draft and quick type query to the current view.
    this.render();
    const state = this.state();
    if (!state) return;
    const key = this.key,
      find = this.findStates.get(key);
    this.dynamicDialog = openViewFilterDialog({
      snapshot: state.snapshot,
      profile: state.profile,
      viewId: state.view.id,
      quick: query(find?.type ?? "", find?.text ?? ""),
      value: this.filterStates.get(key) ?? { sources: [], mode: "select" },
      apply: (value) => {
        if (this.key !== key) return false;
        this.filterStates.set(key, value);
        el<HTMLSelectElement>("view-filter-mode").value = value.mode;
        this.refreshFind();
        return true;
      },
      clear: () => {
        if (this.key === key) this.clearFilters();
      },
    });
  }

  showBrowser(open = true): void {
    this.browserOpen = open;
    el("palette").hidden = open;
    el("model-browser").hidden = !open;
    for (const [id, selected] of [
      ["create-tab", !open],
      ["browse-tab", open],
    ] as const) {
      el(id).setAttribute("aria-selected", String(selected));
      el(id).tabIndex = selected ? 0 : -1;
    }
    if (open) this.renderBrowser();
    else {
      this.browserTask.cancel();
      clearTimeout(this.browserTimer);
      this.browserTimer = undefined;
      if (!this.browserMatches) this.browserToken = "";
    }
  }

  private presence(match: ObjectMatch, view: ViewProjection): string[] {
    return match.kind === "node"
      ? Object.values(view.nodes)
          .filter((node) => node.entityId === match.objectId)
          .map((node) => node.id)
      : Object.values(view.edges)
          .filter((edge) => edge.relationshipId === match.objectId)
          .map((edge) => edge.id);
  }
  private eligible(match: ObjectMatch, state: NonNullable<ReturnType<ViewUI["state"]>>): boolean {
    const { snapshot, profile, view } = state;
    if (view.all) return false;
    if (match.kind === "node") return allowsNodeType(profile, view.viewTypeId, match.type);
    const relation = snapshot.document.relationships[match.objectId];
    return (
      !!relation &&
      allowsEdgeType(profile, view.viewTypeId, relation.type) &&
      [relation.sourceId, relation.targetId].every((id) => {
        const entity = snapshot.document.entities[id];
        return !!entity && allowsNodeType(profile, view.viewTypeId, entity.type);
      })
    );
  }
  private renderBrowser(): void {
    if (!this.browserOpen) return;
    const state = this.state();
    const list = el("browser-results");
    if (!state) {
      list.replaceChildren(text("p", "Open a model to explore its objects.", "sidebar-empty"));
      return;
    }
    const quick = query(
      el<HTMLSelectElement>("object-type").value,
      el<HTMLInputElement>("object-query").value,
    );
    const token = JSON.stringify([this.key, state.snapshot.checksum, quick]);
    if (token !== this.browserToken) {
      clearTimeout(this.browserTimer);
      this.browserTask.cancel();
      this.browserToken = token;
      this.browserMatches = undefined;
      list.replaceChildren(text("p", "Searching model objects…", "sidebar-empty"));
      el("browser-count").textContent = "Evaluating query…";
      el<HTMLButtonElement>("add-selected-objects").disabled = true;
      this.browserTimer = setTimeout(() => {
        this.browserTimer = undefined;
        void this.browserTask
          .run((signal) =>
            this.browserRunner.run(
              createGraphQuerySnapshot(state.snapshot.document, state.profile),
              {
                expression: compileViewSources(state.profile, [], { empty: "all", quick }),
                resultKind: "selection",
              },
              { signal },
            ),
          )
          .then((result) => {
            if (!result || this.browserToken !== token || !this.browserOpen) return;
            if (!result.selection) throw new Error("The search did not return a graph selection.");
            this.browserMatches = this.objectMatches(state, result);
            this.renderBrowser();
          })
          .catch((error) => {
            if (
              this.browserToken !== token ||
              !this.browserOpen ||
              !logQueryFailure(error, "Finding model objects", state.snapshot, state.view.id)
            )
              return;
            list.replaceChildren(
              text("p", error instanceof Error ? error.message : String(error), "sidebar-empty"),
            );
            el("browser-count").textContent = "Query error";
            this.ctx.report(error);
          });
      }, 140);
      return;
    }
    if (!this.browserMatches) return;
    list.replaceChildren();
    const { snapshot, profile, view } = state;
    const scope = el<HTMLSelectElement>("object-scope").value;
    const dynamic = this.hidesCounts(snapshot.document, view.id);
    const hideScopedCounts = dynamic && scope !== "all";
    const matches = this.browserMatches.filter(
      (match) =>
        scope === "all" ||
        (scope === "present"
          ? this.presence(match, view).length > 0
          : this.presence(match, view).length === 0 && this.eligible(match, state)),
    );
    for (const id of this.browserSelected) {
      const entity = snapshot.document.entities[id];
      const relation = snapshot.document.relationships[id];
      const object = entity ?? relation;
      if (
        !object ||
        !this.eligible(
          { objectId: id, type: object.type, kind: entity ? "node" : "edge", label: "" },
          state,
        )
      )
        this.browserSelected.delete(id);
    }
    const matchSummary = hideScopedCounts
      ? matches.length
        ? "Matching objects"
        : "No matching objects"
      : `${matches.length} ${matches.length === 1 ? "object" : "objects"}`;
    const selectionSummary = dynamic
      ? this.browserSelected.size
        ? "Selection ready"
        : ""
      : `${this.browserSelected.size} selected`;
    el("browser-count").textContent = [matchSummary, selectionSummary].filter(Boolean).join(" · ");
    if (!matches.length)
      list.append(
        text("p", "No matching objects. Try another type, text, or scope.", "sidebar-empty"),
      );
    for (const match of matches.slice(0, this.browserLimit)) {
      const present = this.presence(match, view).length > 0;
      const eligible = this.eligible(match, state);
      const row = text("div", "", "object-row");
      row.dataset.objectId = match.objectId;
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = this.browserSelected.has(match.objectId);
      check.setAttribute("aria-label", `Select ${match.label}`);
      check.disabled = !eligible || present;
      check.addEventListener("change", () => {
        if (check.checked && this.browserSelected.size >= 256) {
          check.checked = false;
          this.ctx.notify(
            "Add up to 256 objects at a time. Add this selection, then continue browsing.",
          );
          return;
        }
        if (check.checked) this.browserSelected.add(match.objectId);
        else this.browserSelected.delete(match.objectId);
        this.renderBrowser();
      });
      const content = text("div", "", "object-row-content");
      const inspect = button(match.label || match.objectId, "object-name", () => {
        if (present) void this.reveal(match.objectId, view.id);
        else this.showPopover(match.objectId, inspect, true);
      });
      inspect.title =
        match.kind === "node"
          ? `${match.label}\n${match.objectId}`
          : `${match.label}\nRelationship: ${match.objectId}`;
      const type = (match.kind === "node" ? profile.nodeTypes : profile.edgeTypes).find(
        (type) => type.id === match.type,
      );
      const typeLabel = type ? originLabel(type) : match.type;
      content.append(
        inspect,
        text(
          "small",
          `${typeLabel} · ${present ? "in view" : eligible ? "available" : "outside view type"}`,
        ),
        text("small", match.objectId, "object-identity"),
      );
      if (match.kind === "edge") {
        const relation = snapshot.document.relationships[match.objectId];
        content.append(
          text(
            "small",
            `${snapshot.document.entities[relation.sourceId]?.label ?? relation.sourceId} → ${snapshot.document.entities[relation.targetId]?.label ?? relation.targetId}`,
            "object-endpoints",
          ),
        );
      }
      const action = button(present ? "↗" : "+", "icon-button", () =>
        present ? void this.reveal(match.objectId, view.id) : void this.include([match.objectId]),
      );
      action.setAttribute("aria-label", `${present ? "Reveal" : "Add"} ${match.label}`);
      action.title = present
        ? "Reveal in this view"
        : eligible
          ? "Add this shared object to the view"
          : "Generalize this view or choose an allowed type to add this object";
      action.disabled = !this.ctx.ready() || (!present && !eligible);
      row.append(check, content, action);
      list.append(row);
    }
    if (matches.length > this.browserLimit)
      list.append(
        button(
          hideScopedCounts
            ? "Show more objects"
            : `Show more (${matches.length - this.browserLimit})`,
          "button secondary full-width",
          () => {
            this.browserLimit += 80;
            this.renderBrowser();
          },
        ),
      );
    el<HTMLButtonElement>("add-selected-objects").disabled =
      !this.browserSelected.size || view.all || !this.ctx.ready();
    el<HTMLButtonElement>("clear-object-selection").disabled = !this.browserSelected.size;
    el("browser-actions").hidden = view.all;
  }

  private async chooseExisting(): Promise<void> {
    const state = this.state();
    if (!state || state.view.all || !this.ctx.ready()) return;
    const { snapshot, profile, view } = state;
    const choices = [
      ...Object.values(snapshot.document.entities).map((item) => ({
        objectId: item.id,
        kind: "node" as const,
        type: item.type,
        label: item.label,
      })),
      ...Object.values(snapshot.document.relationships).map((item) => ({
        objectId: item.id,
        kind: "edge" as const,
        type: item.type,
        label:
          item.label || profile.edgeTypes.find((type) => type.id === item.type)?.label || item.id,
      })),
    ]
      .filter((item) => this.eligible(item, state))
      .map((item) => {
        const type = (item.kind === "node" ? profile.nodeTypes : profile.edgeTypes).find(
          (type) => type.id === item.type,
        );
        return {
          id: item.objectId,
          label: item.label,
          type: type?.label ?? item.type,
          owner: type?.systemLabel ?? type?.systemId,
          detail: this.presence(item, view).length
            ? "Already in this view"
            : "Shared object · add a placement",
        };
      });
    const chosen = await pickIdentity({
      title: "Reuse model objects",
      provider: localIdentityProvider(choices),
      multiple: true,
      actionLabel: "Add to view",
      description:
        "Add existing objects and preserve their identities. Search labels, types, subsystems or IDs.",
    });
    if (
      !chosen?.length ||
      snapshot.document.id !== this.ctx.snapshot()?.document.id ||
      view.id !== this.ctx.viewId()
    )
      return;
    if (chosen.length > 256) {
      this.ctx.notify("Choose up to 256 objects for one addition.");
      return;
    }
    await this.include(chosen.map((item) => item.id));
  }

  private explainVisibility(): void {
    const state = this.state();
    if (!state) return;
    const { snapshot, profile, view } = state,
      saved = snapshot.document.views[view.id];
    const dialog = document.createElement("dialog");
    dialog.className = "identity-picker";
    dialog.setAttribute("aria-labelledby", "view-visibility-title");
    const title = text("h2", "Why an object is visible");
    title.id = "view-visibility-title";
    const description = text(
      "p",
      view.all
        ? "All model has one placement for every shared identity. Temporary filters can still narrow what the canvas displays."
        : "A view combines membership, a type preset, temporary filters and presentation settings. Each has a separate effect.",
      "identity-picker-help",
    );
    const list = text("div", "", "identity-picker-results");
    const type = viewTypeFor(profile, view.viewTypeId);
    const levels = [
      [
        "Membership",
        view.all
          ? "Every shared model object."
          : saved?.sources?.length
            ? "Manual placements plus results of saved source queries. Removing a source-supported occurrence can be reversed by a later source refresh."
            : "Manually included objects and relationships. Reuse adds placements while preserving identities.",
      ],
      [
        "View type",
        `${type?.label ?? view.viewTypeId} filters the types shown. ${view.hiddenNodeCount + view.hiddenEdgeCount ? "Some retained members are hidden by this preset." : "No retained members are hidden by this preset."} Changing the preset preserves those objects and their layout.`,
      ],
      [
        "Representation",
        `${type?.renderer ?? "graph"} canvas${type?.interaction ? ` · ${type.interaction} interaction` : ""}. ${type?.purpose ?? "The renderer presents the same shared objects using this view’s interaction model."}`,
      ],
      [
        "Temporary filter",
        this.ctx.visibleFilter?.()
          ? "Show matches only is active. Clear the filter to restore the current view members."
          : "The temporary filter is not hiding members. Find may still highlight a subset.",
      ],
      [
        "Notation and detail",
        "Browser presentation modes change how objects are drawn. Semantic zoom and collapsed slots change visible detail without removing objects or relations.",
      ],
      [
        "Layout",
        "Position, routes, bands and pins organize occurrences. They do not declare containment, subtyping or new facts.",
      ],
    ];
    for (const [label, explanation] of levels) {
      const row = text("section", "", "identity-picker-row");
      const body = text("div", "");
      body.append(text("strong", label), text("p", explanation, "identity-picker-help"));
      row.append(body);
      list.append(row);
    }
    const actions = text("div", "", "identity-picker-footer");
    if (!view.all && view.viewTypeId !== "general")
      actions.append(
        button("Reveal retained types", "button secondary", () => {
          dialog.close();
          void this.setViewType("general");
        }),
      );
    if (this.ctx.visibleFilter?.())
      actions.append(
        button("Clear temporary filter", "button secondary", () => {
          dialog.close();
          this.clearFilters();
        }),
      );
    actions.append(button("Close", "button secondary", () => dialog.close()));
    const prior = document.activeElement;
    dialog.append(title, description, list, actions);
    document.body.append(dialog);
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus();
    });
    dialog.showModal();
  }

  private async include(
    ids: string[],
    relationships = el<HTMLInputElement>("include-connections").checked,
  ): Promise<void> {
    const state = this.state();
    if (!state || state.view.all || !ids.length || !this.ctx.ready()) return;
    const { snapshot, view } = state;
    const entityIds = ids.filter((id) => Object.hasOwn(snapshot.document.entities, id));
    const relationshipIds = ids.filter((id) => Object.hasOwn(snapshot.document.relationships, id));
    const center = this.ctx.canvas()?.center();
    this.pendingReveal = { modelId: snapshot.document.id, viewId: view.id, objectIds: ids };
    const next = await this.ctx.submit(
      [
        {
          kind: "includeObjects",
          viewId: view.id,
          ...(entityIds.length ? { entityIds } : {}),
          ...(relationshipIds.length ? { relationshipIds } : {}),
          includeRelations: relationships,
          ...(center
            ? { position: { x: Math.round(center.x - 86), y: Math.round(center.y - 31) } }
            : {}),
        },
      ],
      snapshot,
    );
    if (next) {
      ids.forEach((id) => this.browserSelected.delete(id));
      this.render();
    } else this.pendingReveal = undefined;
  }

  async reveal(objectId: string, targetViewId: string): Promise<void> {
    const state = this.state();
    if (!state) return;
    const focusCanvas = el("usage-popover").contains(document.activeElement);
    this.hidePopover();
    this.pendingReveal = {
      modelId: state.snapshot.document.id,
      viewId: targetViewId,
      objectIds: [objectId],
      focusCanvas,
    };
    if (targetViewId !== state.view.id) {
      const target = projectView(state.snapshot.document, state.profile, targetViewId);
      const selection = [
        ...Object.values(target.nodes)
          .filter((node) => node.entityId === objectId)
          .map((node) => nodeKey(node.id)),
        ...Object.values(target.edges)
          .filter((edge) => edge.relationshipId === objectId)
          .map((edge) => edgeKey(edge.id)),
      ];
      await this.ctx.openView(targetViewId, state.snapshot, selection);
    }
    this.flushReveal();
  }
  private flushReveal(): void {
    const state = this.state();
    const pending = this.pendingReveal;
    if (
      !state ||
      !pending ||
      !this.ctx.ready() ||
      state.snapshot.document.id !== pending.modelId ||
      state.view.id !== pending.viewId
    )
      return;
    const wanted = new Set(pending.objectIds);
    const ids = [
      ...Object.values(state.view.nodes)
        .filter((node) => wanted.has(node.entityId))
        .map((node) => nodeKey(node.id)),
      ...Object.values(state.view.edges)
        .filter((edge) => wanted.has(edge.relationshipId))
        .map((edge) => edgeKey(edge.id)),
    ];
    if (!ids.length) {
      const raw = state.snapshot.document.views[state.view.id];
      if (
        raw &&
        [
          ...Object.values(raw.nodes).map((node) => node.entityId),
          ...Object.values(raw.edges).map((edge) => edge.relationshipId),
        ].some((id) => wanted.has(id))
      ) {
        this.pendingReveal = undefined;
        this.ctx.notify(
          "This object is retained in the view but hidden by its type. Choose General to reveal it.",
        );
        if (pending.focusCanvas) this.focusCanvas();
      }
      return;
    }
    this.pendingReveal = undefined;
    void this.ctx.canvas()?.select(ids, { center: true }).catch(this.ctx.report);
    if (pending.focusCanvas) this.focusCanvas();
  }

  showDialog(mode: DialogMode, selectedEntityIds?: string[], targetViewId?: string): void {
    const state = this.state(targetViewId);
    const dialog = el<HTMLDialogElement>("view-dialog");
    if (!state || dialog.open || this.dialogSaving || (mode === "rename" && state.view.all)) return;
    const selection = this.ctx.selection().map((id) => id.slice(5));
    if (mode === "selection" && !selection.length) return;
    if (mode === "selection" && selection.length > 256) {
      this.ctx.notify("Select up to 256 occurrences for a subview, or duplicate the whole view.");
      return;
    }
    const seeds =
      mode === "generate"
        ? [
            ...new Set(
              selectedEntityIds ??
                selection.flatMap((id) =>
                  state.view.nodes[id] ? [state.view.nodes[id].entityId] : [],
                ),
            ),
          ]
        : undefined;
    if (seeds && !seeds.length) {
      this.ctx.notify("Select at least one existing object.");
      return;
    }
    if (seeds && seeds.length > 500) {
      this.ctx.notify("Select up to 500 objects for a generated view.");
      return;
    }
    const compatible = seeds
      ? new Set(
          selectionViewTypes(state.snapshot.document, state.profile, seeds)
            .filter((type) => type.compatible)
            .map((type) => type.id),
        )
      : undefined;
    this.dialogState = {
      mode,
      base: state.snapshot,
      sourceViewId: state.view.id,
      selection,
      seeds,
      ...(targetViewId ? { returnViewId: targetViewId } : {}),
    };
    el<HTMLDetailsElement>("view-menu").open = false;
    el("view-dialog-title").textContent = {
      create: "New view",
      rename: "Rename view",
      clone: "Duplicate view",
      selection: "New subview from selection",
      generate: "Generate view from selection",
    }[mode];
    el("view-submit").textContent =
      mode === "rename" ? "Save name" : mode === "clone" ? "Duplicate view" : "Create view";
    el<HTMLInputElement>("view-name").value =
      mode === "create"
        ? ""
        : mode === "generate"
          ? `${seeds?.length === 1 ? state.snapshot.document.entities[seeds[0]].label || seeds[0] : "Selected objects"} · context`.slice(
              0,
              120,
            )
          : mode === "rename"
            ? state.view.name
            : (mode === "clone" ? `${state.view.name} copy` : `${state.view.name} selection`).slice(
                0,
                120,
              );
    const select = el<HTMLSelectElement>("view-preset");
    select.replaceChildren(
      ...viewTypeOptions(
        getViewTypes(state.profile).filter((type) => !compatible || compatible.has(type.id)),
      ),
    );
    el("view-preset-help").replaceChildren(
      informationButton(
        () => viewTypeHelp(getViewTypes(state.profile).find((type) => type.id === select.value)),
        { container: dialog, label: "About selected view type" },
      ),
    );
    select.value =
      mode === "create"
        ? "general"
        : mode === "generate" && !compatible?.has(state.view.viewTypeId)
          ? "general"
          : state.view.viewTypeId;
    el("view-purpose-choices").replaceChildren();
    el("view-purpose-choices").hidden = mode !== "create" && mode !== "generate";
    if (mode === "create" || mode === "generate") {
      const purposes = el("view-purpose-choices");
      purposes.append(
        text("h3", "Start with a purpose"),
        text(
          "p",
          "Choose an existing view type, then review its contents before creating the view.",
          "form-help",
        ),
      );
      const choices = text("div", "", "view-purpose-buttons");
      const available = getViewTypes(state.profile).filter(
        (type) => !compatible || compatible.has(type.id),
      );
      for (const purpose of purposeViewChoices(available)) {
        const choice = button(purpose.label, "button secondary", () => {
          if (!purpose.typeId) return;
          select.value = purpose.typeId;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        choice.disabled = !purpose.typeId;
        choice.title = purpose.typeId
          ? purpose.help
          : "This model has no compatible view type for this purpose.";
        choices.append(choice);
      }
      if (this.ctx.reviewStatements)
        choices.append(
          button("Review statements", "button secondary", () => {
            dialog.close();
            this.ctx.reviewStatements!();
          }),
        );
      purposes.append(choices);
    }
    el("view-preset-label").textContent =
      mode === "generate" ? "1. Choose a compatible view type" : "View type";
    select.hidden = mode === "rename";
    el("view-preset-label").hidden = mode === "rename";
    el("view-preset-help").hidden = mode === "rename";
    this.prefillPanel?.dispose();
    this.prefillPanel = undefined;
    el("view-prefill-slot").replaceChildren();
    if (mode === "create" || mode === "generate") {
      this.prefillPanel = new ViewPrefillPanel({
        snapshot: state.snapshot,
        profile: state.profile,
        viewTypeId: select.value,
        selectedObjectIds:
          seeds ??
          selection.flatMap((id) => (state.view.nodes[id] ? [state.view.nodes[id].entityId] : [])),
        selectionSeeds: seeds,
        currentSnapshot: () => this.ctx.snapshot(),
        currentProfile: () => this.ctx.profile(),
        onChange: () => {
          el<HTMLButtonElement>("view-submit").disabled =
            this.dialogSaving || this.prefillPanel?.canApply === false;
        },
      });
      el("view-prefill-slot").append(this.prefillPanel.element);
    }
    el<HTMLButtonElement>("view-submit").disabled = this.prefillPanel?.canApply === false;
    this.dialogHelp();
    dialog.showModal();
  }
  private dialogHelp(): void {
    const state = this.dialogState;
    const profile = this.ctx.profile();
    if (!state) return;
    const type = getViewTypes(profile!).find(
      (type) => type.id === el<HTMLSelectElement>("view-preset").value,
    );
    const description = [
      type?.purpose ?? type?.description,
      type?.renderer ? `${type.renderer} canvas` : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    el("view-dialog-help").textContent =
      state.mode === "rename"
        ? "Only this view’s name changes."
        : `${
            state.mode === "create"
              ? "Start empty or select a query below to fill the view with existing model objects."
              : state.mode === "generate"
                ? `${state.seeds?.length ?? 0} selected objects. Only compatible view types are shown. Selected objects are kept manually; a query adds existing context. Preview before creating the view.`
                : state.mode === "clone"
                  ? "Copy the layout and references. Editing shared objects still updates every view."
                  : `${this.hidesCounts(state.base.document, state.sourceViewId) ? "Use the current selection." : `${state.selection.length} selected occurrences.`} Selected relationships include their endpoints; connections between selected nodes are included. The subview has independent membership and layout.`
          } ${description}`;
  }
  private async submitDialog(): Promise<void> {
    const state = this.dialogState;
    const name = el<HTMLInputElement>("view-name").value.trim();
    if (!state || !name || this.dialogSaving) return;
    const viewId =
      state.mode === "rename" ? state.sourceViewId : `view-${createUuid().slice(0, 12)}`;
    const viewTypeId = el<HTMLSelectElement>("view-preset").value;
    const operation: Operation =
      state.mode === "create" || state.mode === "generate"
        ? { kind: "createView", viewId, name, viewTypeId }
        : state.mode === "rename"
          ? { kind: "renameView", viewId, name }
          : {
              kind: "cloneView",
              sourceViewId: state.sourceViewId,
              viewId,
              name,
              viewTypeId,
              ...(state.mode === "selection"
                ? { selection: state.selection, parentViewId: state.sourceViewId }
                : {}),
            };
    const submit = el<HTMLButtonElement>("view-submit");
    let controls: (
      | HTMLInputElement
      | HTMLSelectElement
      | HTMLTextAreaElement
      | HTMLButtonElement
    )[] = [];
    try {
      if (this.ctx.snapshot()?.document.id !== state.base.document.id)
        throw new Error("The model changed. Reopen the view action before saving.");
      const prefill =
        state.mode === "create" || state.mode === "generate"
          ? this.prefillPanel?.prepare(viewId)
          : undefined;
      const manual = state.seeds
        ? prefillIncludeOperations(viewId, { nodeIds: state.seeds, edgeIds: [] })
        : [];
      this.dialogSaving = true;
      submit.disabled = true;
      controls = [
        ...el("view-form").querySelectorAll<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement
        >("input,select,textarea,button"),
      ].filter((control) => !control.disabled);
      for (const control of controls) control.disabled = true;
      const next = await this.ctx.submit(
        [operation, ...manual, ...(prefill?.operations ?? [])],
        prefill?.base ?? state.base,
      );
      if (next) {
        if (
          this.ctx.snapshot()?.document.id === state.base.document.id &&
          state.mode !== "rename" &&
          viewId !== this.ctx.viewId()
        ) {
          await this.ctx.openView(viewId, next);
          if (state.returnViewId) state.returnViewId = viewId;
        }
        el<HTMLDialogElement>("view-dialog").close();
      }
    } catch (error) {
      if (this.prefillPanel?.selected)
        this.prefillPanel.fail(error instanceof Error ? error.message : String(error));
      else this.ctx.report(error);
    } finally {
      this.dialogSaving = false;
      for (const control of controls) control.disabled = false;
      submit.disabled = this.prefillPanel?.canApply === false;
    }
  }
  private async setViewType(viewTypeId: string): Promise<void> {
    const state = this.state();
    if (!state || state.view.all || state.view.viewTypeId === viewTypeId) return;
    el<HTMLDetailsElement>("view-menu").open = false;
    await this.ctx.deactivate();
    await this.ctx.submit(
      [{ kind: "setViewType", viewId: state.view.id, viewTypeId }],
      state.snapshot,
    );
    this.render();
  }
  private async deleteView(
    viewId = this.ctx.viewId(),
    discardChanges = false,
  ): Promise<ModelSnapshot | undefined> {
    const snapshot = this.ctx.snapshot();
    if (!snapshot || viewId === ALL_VIEW_ID) return;
    el<HTMLDetailsElement>("view-menu").open = false;
    if (
      !(await confirmAction({
        title: "Delete view",
        message: viewDeletionConfirmation(snapshot, viewId, discardChanges),
        confirmLabel: "Delete view",
        danger: true,
      }))
    )
      return;
    const latest = this.ctx.snapshot();
    if (!latest || latest.document.id !== snapshot.document.id)
      throw new Error("The model changed. Reopen Views before deleting a view.");
    if (!latest.document.views[viewId]) return latest;
    const next = await this.ctx.submit([{ kind: "deleteView", viewId }], latest);
    if (!next)
      throw new Error("The view could not be deleted. Review the sync message and try again.");
    // Central working-snapshot navigation opens a surviving parent or All model
    // when the active view disappears, including changes from other writers.
    return next;
  }

  usageSection(objectId: string): HTMLElement {
    const slot = text("section", "", "object-context");
    slot.dataset.usageObject = objectId;
    this.fillUsageSection(slot);
    return slot;
  }
  showUsage(objectId: string, anchor?: HTMLElement): void {
    this.showPopover(objectId, anchor, true);
  }
  private fillUsageSection(slot: HTMLElement): void {
    const state = this.state(),
      objectId = slot.dataset.usageObject!;
    const hideCounts = !!state && this.hidesCounts(state.snapshot.document, state.view.id);
    const display = state && getDisplayOptions(state.snapshot.document.id);
    if (
      !state ||
      (slot.dataset.checksum === state.snapshot.checksum &&
        slot.dataset.usageView === state.view.id &&
        slot.dataset.hideCounts === String(hideCounts) &&
        this.usageDisplays.get(slot) === display)
    )
      return;
    const oldKey = this.usageKeys.get(slot);
    if (oldKey) this.ctx.idleWork.cancel(oldKey);
    if (
      !state.snapshot.document.entities[objectId] &&
      !state.snapshot.document.relationships[objectId]
    ) {
      slot.replaceChildren();
      return;
    }
    const wasOpen = slot.querySelector<HTMLDetailsElement>(".usage-views")?.open ?? false;
    const connectionsOpen =
      slot.querySelector<HTMLDetailsElement>(".object-connections")?.open ?? false;
    slot.dataset.checksum = state.snapshot.checksum;
    slot.dataset.usageView = state.view.id;
    slot.dataset.hideCounts = String(hideCounts);
    this.usageDisplays.set(slot, display!);
    slot.replaceChildren();
    const heading = text("div", "", "context-heading");
    heading.append(text("h3", "Shared model object"));
    const show = button("Info", "button secondary compact", () =>
      this.showPopover(objectId, show, true),
    );
    show.setAttribute("aria-haspopup", "dialog");
    heading.append(show);
    slot.append(heading, text("code", objectId, "object-id"));
    const details = document.createElement("details");
    details.className = "usage-views";
    details.open = wasOpen;
    const summary = text("summary", "Views using this object");
    details.append(summary);
    const connections = document.createElement("details");
    connections.className = "object-connections";
    connections.open = connectionsOpen;
    const connectionSummary = text("summary", "Connections");
    connections.append(connectionSummary);
    slot.append(details, connections);

    // Collapsed details have no visible results to maintain. For expanded
    // details, retain the iterator across input interruptions and replace it
    // when the snapshot changes. Geometry is never part of this lookup.
    const key = `section:${++this.usageSerial}`;
    this.usageKeys.set(slot, key);
    const steps = objectUsageSteps(state.snapshot.document, state.profile, objectId);
    let usage: ObjectUsage | undefined,
      viewIndex = 0,
      connectionsLoaded = false;
    const viewList = text("div", "", "usage-list");
    const current = () =>
      slot.isConnected &&
      this.usageKeys.get(slot) === key &&
      this.ctx.snapshot()?.checksum === state.snapshot.checksum &&
      this.ctx.viewId() === state.view.id &&
      this.hidesCounts(state.snapshot.document, state.view.id) === hideCounts &&
      getDisplayOptions(state.snapshot.document.id) === display;
    const populate = () => {
      if (!details.open && !connections.open) {
        this.ctx.idleWork.cancel(key);
        slot.removeAttribute("aria-busy");
        return;
      }
      if (viewList.isConnected && (!connections.open || connectionsLoaded)) return;
      slot.setAttribute("aria-busy", "true");
      this.ctx.idleWork.schedule(key, async (task) => {
        if (!current()) return;
        while (!usage) {
          const next = steps.next();
          if (next.done) usage = next.value;
          await task.checkpoint();
        }
        while (details.open && viewIndex < usage.views.length) {
          const row = this.usageList({ ...usage, views: [usage.views[viewIndex++]] }, state);
          viewList.append(...row.childNodes);
          await task.checkpoint();
        }
        if (!task.isCurrent() || !current()) return;
        summary.textContent = `Used in ${usage.views.length} ${usage.views.length === 1 ? "view" : "views"}`;
        if (details.open && !viewList.isConnected) details.append(viewList);
        if (connections.open && !connectionsLoaded) {
          const model = state.snapshot.document;
          const relations =
            usage.kind === "node"
              ? (usage.views.find((view) => view.all)?.related ?? []).map(
                  (item) => model.relationships[item.relationshipId],
                )
              : [model.relationships[objectId]];
          const presentNodes = new Set<string>(),
            presentEdges = new Set<string>();
          let work = 0;
          for (const id in state.view.nodes) {
            presentNodes.add(state.view.nodes[id].entityId);
            if (++work % 128 === 0) await task.checkpoint();
          }
          for (const id in state.view.edges) {
            presentEdges.add(state.view.edges[id].relationshipId);
            if (++work % 128 === 0) await task.checkpoint();
          }
          if (!task.isCurrent() || !current() || !connections.open) return;
          connectionSummary.textContent =
            usage.kind === "node"
              ? hideCounts
                ? "Connections"
                : `Connections (${relations.length})`
              : "Relationship endpoints";
          const list = text("div", "", "connection-list");
          let limit = 20;
          const resolvedUsage = usage;
          const render = () => {
            list.replaceChildren();
            for (const relation of relations.slice(0, limit)) {
              const type =
                state.profile.edgeTypes.find((type) => type.id === relation.type)?.label ??
                relation.type;
              const endpoints =
                resolvedUsage.kind === "edge"
                  ? [relation.sourceId, relation.targetId]
                  : [relation.sourceId === objectId ? relation.targetId : relation.sourceId];
              for (const [index, other] of endpoints.entries()) {
                const entity = model.entities[other];
                const row = text("div", "", "connection-row");
                const universalKind = state.profile.edgeTypes.find(
                  (type) => type.id === relation.type,
                )?.universalKind;
                const undirected = universalKind === "relates" || universalKind === "is-the-same";
                const direction = undirected
                  ? "Associated"
                  : resolvedUsage.kind === "edge"
                    ? index === 0
                      ? "Source"
                      : "Target"
                    : relation.sourceId === objectId
                      ? "Outgoing"
                      : "Incoming";
                const portId =
                  resolvedUsage.kind === "edge"
                    ? index === 0
                      ? relation.sourcePortId
                      : relation.targetPortId
                    : relation.sourceId === objectId
                      ? relation.targetPortId
                      : relation.sourcePortId;
                row.append(
                  text("small", `${direction} · ${type}${portId ? ` · port ${portId}` : ""}`),
                );
                const targetId = resolvedUsage.kind === "edge" ? other : relation.id;
                const present =
                  resolvedUsage.kind === "edge"
                    ? presentNodes.has(other)
                    : presentEdges.has(relation.id);
                const target: ObjectMatch = {
                  kind: resolvedUsage.kind === "edge" ? "node" : "edge",
                  objectId: targetId,
                  type: resolvedUsage.kind === "edge" ? (entity?.type ?? "") : relation.type,
                  label: entity?.label ?? other,
                };
                const open = button(
                  entity?.label || other,
                  "connection-name",
                  () => void this.reveal(other, present ? state.view.id : ALL_VIEW_ID),
                );
                open.disabled = !entity;
                open.title = present ? "Reveal related node" : "Reveal related node in All model";
                row.append(open);
                const add = button(
                  present ? "Reveal" : "Add connection",
                  "button secondary compact",
                  () =>
                    present
                      ? void this.reveal(targetId, state.view.id)
                      : void this.include([targetId], false),
                );
                add.disabled = !this.ctx.ready() || (!present && !this.eligible(target, state));
                row.append(add);
                list.append(row);
              }
            }
            if (relations.length > limit)
              list.append(
                button(
                  hideCounts
                    ? "Show more connections"
                    : `Show ${Math.min(20, relations.length - limit)} more`,
                  "button secondary full-width",
                  () => {
                    limit += 20;
                    render();
                  },
                ),
              );
          };
          render();
          connections.append(list);
          connectionsLoaded = true;
        }
        slot.removeAttribute("aria-busy");
      });
    };
    details.addEventListener("toggle", populate);
    connections.addEventListener("toggle", populate);
    if (wasOpen || connectionsOpen) populate();
  }

  private usageList(
    usage: ObjectUsage,
    state: NonNullable<ReturnType<ViewUI["state"]>>,
    previews = false,
  ): HTMLElement {
    const list = text("div", "", "usage-list");
    for (const view of usage.views) {
      const dynamic = isDynamicView(state.snapshot.document, view.viewId);
      const hideCounts = this.hidesCounts(state.snapshot.document, view.viewId);
      const row = text("div", "", "usage-row");
      row.classList.toggle("current", view.viewId === this.ctx.viewId());
      row.dataset.dynamicView = String(dynamic);
      const open = button(
        view.name,
        "usage-view-name",
        () => void this.reveal(usage.objectId, view.viewId),
      );
      if (dynamic) open.append(dynamicViewMarker());
      open.setAttribute("aria-label", viewAccessibleLabel(view.name, dynamic));
      open.title = viewAccessibleLabel(
        view.visibleOccurrenceIds.length
          ? "Open view and select this object"
          : "Open view; object is hidden by its type",
        dynamic,
      );
      const visible = view.visibleOccurrenceIds.length;
      if (previews) {
        open.classList.add("usage-preview-link");
        open.dataset.usageFocus = `view:${view.viewId}`;
        if (view.viewId === this.ctx.viewId()) open.setAttribute("aria-current", "true");
        this.appendPreview(open, state, view.viewId, usage, usage.views.length > 6);
      }
      row.append(
        open,
        text(
          "small",
          `${view.all ? "Always complete" : (viewTypeFor(state.profile, view.viewTypeId)?.label ?? view.viewTypeId)}${view.viewId === this.ctx.viewId() ? " · current" : ""}`,
        ),
      );
      const relatedCount = view.related.filter((item) => item.visible).length;
      row.append(
        text(
          "small",
          visible
            ? hideCounts
              ? "Shown in this view"
              : `${visible} ${visible === 1 ? "occurrence" : "occurrences"}${view.related.length ? ` · ${relatedCount} ${relatedCount === 1 ? "connection" : "connections"} shown` : ""}`
            : "Retained · hidden by view type",
          visible ? "" : "hidden-member",
        ),
      );
      if (usage.kind === "node" && view.related.length) {
        for (const related of view.related.slice(0, 3)) {
          const kind =
            state.profile.edgeTypes.find((type) => type.id === related.type)?.label ?? related.type;
          const direction = { undirected: "↔", incoming: "←", outgoing: "→", self: "↻" }[
            related.direction
          ];
          row.append(
            text(
              "span",
              `${direction} ${kind}: ${related.label}${related.visible ? "" : " (not shown)"}`,
              "usage-connection",
            ),
          );
        }
        if (view.related.length > 3)
          row.append(
            text(
              "span",
              hideCounts
                ? "More related connections"
                : `+${view.related.length - 3} more related connections`,
              "usage-connection",
            ),
          );
      }
      list.append(row);
    }
    return list;
  }

  private appendPreview(
    link: HTMLButtonElement,
    state: NonNullable<ReturnType<ViewUI["state"]>>,
    viewId: string,
    focus: PreviewFocus,
    lazy: boolean,
  ): void {
    const draw = () =>
      viewPreview(
        state.snapshot.document,
        state.profile,
        viewId,
        focus,
        undefined,
        this.hasVisibleFilter(viewId),
      );
    if (!lazy || typeof IntersectionObserver === "undefined") {
      link.append(draw());
      return;
    }
    const placeholder = text("span", "Loading preview…", "view-preview view-preview-empty");
    // Register a single observer for the popover. Each row supplies its own drawing callback.
    if (!this.previewObserver) {
      this.previewObserver = new IntersectionObserver(
        (entries) => {
          for (const { target, isIntersecting } of entries)
            if (isIntersecting) {
              this.previewObserver?.unobserve(target);
              this.previewDraws.get(target)?.();
              this.previewDraws.delete(target);
            }
        },
        { root: el("usage-popover"), rootMargin: "110px" },
      );
    }
    this.previewDraws.set(placeholder, () => placeholder.replaceWith(draw()));
    link.append(placeholder);
    this.previewObserver.observe(placeholder);
  }

  private trigger(target: EventTarget | null): { id: string; element: Element } | undefined {
    // Slots and their toggles have dedicated hints and must not also open the owner's Info dialog.
    if (!(target instanceof Element) || target.closest(".workspace-port, .slot-toggle")) return;
    const element = target.closest(
      ".workspace-node[data-entity-id], .link-line[data-relationship-id]",
    );
    const id =
      element?.getAttribute("data-entity-id") ?? element?.getAttribute("data-relationship-id");
    return element && id ? { id, element } : undefined;
  }
  private pointerDown(event: PointerEvent): void {
    if (!event.isPrimary) return;
    this.cancelHoverTimer();
    if (!this.popoverPinned) this.hidePopover();
  }
  private pointerOver(event: PointerEvent): void {
    if (event.buttons || this.popoverPinned || this.ctx.canvas()?.gestureState() !== "idle") return;
    const trigger = this.trigger(event.target);
    if (!trigger || trigger.id === this.hoverObject) return;
    this.cancelHoverTimer();
    this.cancelCloseTimer();
    this.hoverObject = trigger.id;
    this.hoverElement = trigger.element;
    this.hoverPoint = { x: event.clientX, y: event.clientY };
    if (this.dismissedHover === trigger.id) return;
    this.hoverTimer = window.setTimeout(() => {
      if (this.hoverObject === trigger.id && this.ctx.canvas()?.gestureState() === "idle")
        this.showPopover(trigger.id, undefined, false);
    }, 650);
  }
  private pointerOut(event: PointerEvent): void {
    const to = this.trigger(event.relatedTarget);
    if (to?.id === this.hoverObject) return;
    if (event.relatedTarget instanceof Node && el("usage-popover").contains(event.relatedTarget)) {
      this.cancelCloseTimer();
      return;
    }
    this.cancelHoverTimer();
    this.hoverObject = undefined;
    this.hoverElement = undefined;
    this.dismissedHover = undefined;
    this.scheduleClose();
  }
  private cancelHoverTimer(): void {
    if (this.hoverTimer !== undefined) window.clearTimeout(this.hoverTimer);
    this.hoverTimer = undefined;
  }
  private cancelCloseTimer(): void {
    if (this.closeTimer !== undefined) window.clearTimeout(this.closeTimer);
    this.closeTimer = undefined;
  }
  private scheduleClose(): void {
    this.cancelCloseTimer();
    if (this.popoverPinned) return;
    this.closeTimer = window.setTimeout(() => {
      const pane = el("usage-popover");
      if (
        !pane.matches(":hover") &&
        !pane.contains(document.activeElement) &&
        !this.hoverElement?.matches(":hover")
      )
        this.hidePopover();
    }, 300);
  }
  private showPopover(
    objectId: string,
    anchor?: HTMLElement,
    pinned = false,
    point = this.hoverPoint,
  ): void {
    const snapshot = this.ctx.snapshot();
    if (
      !snapshot ||
      (!Object.hasOwn(snapshot.document.entities, objectId) &&
        !Object.hasOwn(snapshot.document.relationships, objectId))
    )
      return;
    this.cancelCloseTimer();
    this.cancelHoverTimer();
    this.popoverObject = objectId;
    this.popoverPinned = pinned;
    this.returnFocus = anchor;
    const rect = anchor?.getBoundingClientRect();
    this.popoverPoint = rect ? { x: rect.left - 345, y: rect.bottom } : point;
    const pane = el("usage-popover");
    pane.hidden = false;
    pane.scrollTop = 0;
    this.renderPopover();
    this.positionPopover();
    if (pinned)
      pane
        .querySelector<HTMLButtonElement>('[data-usage-focus="close"]')
        ?.focus({ preventScroll: true });
  }
  private renderPopover(): void {
    const state = this.state();
    if (!state || !this.popoverObject) return;
    const usage = getObjectUsage(state.snapshot.document, state.profile, this.popoverObject);
    this.popoverChecksum = state.snapshot.checksum;
    this.popoverCountsHidden = this.hidesCounts(state.snapshot.document, state.view.id);
    this.popoverDisplay = getDisplayOptions(state.snapshot.document.id);
    const pane = el("usage-popover");
    const scrollTop = pane.scrollTop;
    const active = document.activeElement;
    const focusKey =
      active instanceof HTMLElement && pane.contains(active)
        ? active.dataset.usageFocus
        : undefined;
    this.clearPreviewObserver();
    pane.replaceChildren();
    const header = text("div", "", "usage-popover-header");
    header.append(text("strong", "Info"));
    const hint = text(
      "p",
      "Use Pin to keep this panel open. Double-click a node for its actions, properties and views.",
      "usage-pin-hint",
    );
    hint.hidden = this.popoverPinned;
    const pin = button(this.popoverPinned ? "Pinned" : "Pin", "button secondary compact", () => {
      this.popoverPinned = !this.popoverPinned;
      pin.textContent = this.popoverPinned ? "Pinned" : "Pin";
      pin.setAttribute("aria-pressed", String(this.popoverPinned));
      pane.dataset.pinned = String(this.popoverPinned);
      hint.hidden = this.popoverPinned;
      if (!this.popoverPinned) this.scheduleClose();
    });
    pane.dataset.pinned = String(this.popoverPinned);
    pin.dataset.usageFocus = "pin";
    pin.setAttribute("aria-pressed", String(this.popoverPinned));
    const close = button("×", "icon-button", () => this.closePopover());
    close.dataset.usageFocus = "close";
    close.setAttribute("aria-label", "Close info");
    header.append(pin, close);
    const object =
      usage.kind === "node"
        ? state.snapshot.document.entities[usage.objectId]
        : state.snapshot.document.relationships[usage.objectId];
    const type = (usage.kind === "node" ? state.profile.nodeTypes : state.profile.edgeTypes).find(
      (type) => type.id === object.type,
    );
    const typeInfo = text("dl", "", "usage-object-type");
    typeInfo.append(
      text("dt", usage.kind === "node" ? "Node type" : "Relationship type"),
      text("dd", type ? originLabel(type) : object.type),
    );
    const heading = text("h3", usage.label || usage.objectId);
    if (
      usage.kind === "node" &&
      isDynamicViewReference(
        state.snapshot.document,
        object,
        state.profile.nodeTypes.find((type) => type.id === object.type),
      )
    )
      heading.append(dynamicViewMarker());
    pane.append(header, heading, typeInfo, text("code", usage.objectId, "object-id"));
    if (usage.kind === "edge") {
      const relation = state.snapshot.document.relationships[usage.objectId];
      const universalKind = state.profile.edgeTypes.find(
        (type) => type.id === relation.type,
      )?.universalKind;
      const connector = universalKind === "relates" || universalKind === "is-the-same" ? "↔" : "→";
      const label = (id: string, portId?: string) => {
        const entity = state.snapshot.document.entities[id];
        return `${entity?.label || id}${portId ? ` [${entity?.ports?.find((port) => port.id === portId)?.label ?? portId}]` : ""}`;
      };
      pane.append(
        text(
          "p",
          `${label(relation.sourceId, relation.sourcePortId)} ${connector} ${label(relation.targetId, relation.targetPortId)}`,
          "usage-endpoints",
        ),
      );
    }
    const count = usage.views.length;
    pane.append(
      text(
        "p",
        `${count} ${count === 1 ? "view" : "views"} · one shared ${usage.kind === "node" ? "object" : "relationship"}`,
        "usage-caption",
      ),
      hint,
      this.usageList(usage, state, true),
    );
    pane.scrollTop = scrollTop;
    if (focusKey) {
      const next = [...pane.querySelectorAll<HTMLButtonElement>("[data-usage-focus]")].find(
        (button) => button.dataset.usageFocus === focusKey,
      );
      if (next) next.focus({ preventScroll: true });
      else close.focus({ preventScroll: true });
    }
  }
  private positionPopover(): void {
    const pane = el("usage-popover");
    const rect = pane.getBoundingClientRect();
    pane.style.left = `${Math.max(12, Math.min(this.popoverPoint.x + 16, window.innerWidth - rect.width - 12))}px`;
    pane.style.top = `${Math.max(12, Math.min(this.popoverPoint.y + 14, window.innerHeight - rect.height - 12))}px`;
  }
  private focusCanvas(): void {
    const graph = el("canvas-host").querySelector<SVGSVGElement>("svg.sprotty-graph");
    if (!graph) return;
    graph.setAttribute("tabindex", "0");
    graph.focus({ preventScroll: true });
  }
  private closePopover(): void {
    const focus = this.returnFocus;
    const restore = this.popoverPinned || el("usage-popover").contains(document.activeElement);
    this.dismissedHover = this.hoverObject;
    this.hidePopover();
    if (focus?.isConnected) focus.focus({ preventScroll: true });
    else if (restore) this.focusCanvas();
  }
  private clearPreviewObserver(): void {
    this.previewObserver?.disconnect();
    this.previewObserver = undefined;
    this.previewDraws.clear();
  }
  private hidePopover(): void {
    this.cancelCloseTimer();
    this.cancelHoverTimer();
    this.clearPreviewObserver();
    const pane = el("usage-popover");
    pane.hidden = true;
    pane.replaceChildren();
    this.popoverObject = undefined;
    this.popoverPinned = false;
    this.popoverChecksum = undefined;
    this.returnFocus = undefined;
  }
}
